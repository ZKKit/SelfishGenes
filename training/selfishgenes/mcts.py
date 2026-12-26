"""AlphaZero-style PUCT Monte Carlo tree search."""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Callable

import numpy as np

from .rules import ACTION_COUNT, FINISHED, GameState, PLAYING

# Evaluator: (value for the state's side to move, legal actions, priors aligned with actions)
Evaluator = Callable[[GameState], tuple[float, np.ndarray, np.ndarray]]


@dataclass(frozen=True)
class MCTSConfig:
    simulations: int = 64
    c_puct: float = 2.0
    dirichlet_alpha: float = 0.3
    dirichlet_epsilon: float = 0.25


def uniform_evaluator(state: GameState) -> tuple[float, np.ndarray, np.ndarray]:
    """A neutral policy/value used by tests and simple baselines."""
    actions = state.legal_actions()
    if len(actions) == 0:
        return 0.0, actions, np.empty(0, dtype=np.float32)
    return 0.0, actions, np.full(len(actions), 1.0 / len(actions), dtype=np.float32)


class Node:
    __slots__ = (
        "state",
        "actions",
        "priors",
        "child_visits",
        "child_values",
        "children",
        "expanded",
        "terminal_value",
    )

    def __init__(self, state: GameState) -> None:
        self.state = state
        self.actions: np.ndarray | None = None
        self.priors: np.ndarray | None = None
        self.child_visits: np.ndarray | None = None
        self.child_values: np.ndarray | None = None
        self.children: list[Node | None] = []
        self.expanded = False
        self.terminal_value: float | None = None


class MCTS:
    """One search tree rooted at a position.

    ``root.child_values / root.child_visits`` are from the root player's
    perspective. During backup the leaf value is negated once per edge.
    Unvisited edges have Q = 0 and use the PUCT exploration term.
    """

    def __init__(
        self,
        root_state: GameState,
        evaluator: Evaluator,
        config: MCTSConfig = MCTSConfig(),
        *,
        add_noise: bool = False,
        rng: np.random.Generator | None = None,
    ) -> None:
        self.root_state = root_state
        self.evaluator = evaluator
        self.config = config
        self.c_puct = float(config.c_puct)
        self.root = Node(root_state)
        self.simulations_run = 0

        if root_state.status == FINISHED:
            self.root.terminal_value = root_state.value_for_current_player()
            return
        value, actions, priors = evaluator(root_state)
        self.root.terminal_value = None
        self._expand(self.root, actions, priors, add_noise=add_noise, rng=rng)
        _ = value  # the root value initialises no edge; edges are updated by simulation

    def _expand(
        self,
        node: Node,
        actions: np.ndarray,
        priors: np.ndarray,
        *,
        add_noise: bool = False,
        rng: np.random.Generator | None = None,
    ) -> None:
        actions = np.asarray(actions, dtype=np.int32).reshape(-1)
        priors = np.asarray(priors, dtype=np.float64).reshape(-1)
        if actions.size == 0:
            raise ValueError("Cannot expand a non-terminal node with no legal actions.")
        if priors.size != actions.size:
            raise ValueError("Evaluator returned a different number of priors and actions.")

        priors = np.maximum(priors, 0.0)
        total = float(priors.sum())
        if not np.isfinite(total) or total <= 0.0:
            priors = np.full(actions.size, 1.0 / actions.size, dtype=np.float64)
        else:
            priors = priors / total

        if add_noise:
            if rng is None:
                raise ValueError("Dirichlet root noise requires an RNG.")
            alpha = np.full(actions.size, self.config.dirichlet_alpha, dtype=np.float64)
            noise = rng.dirichlet(alpha)
            epsilon = self.config.dirichlet_epsilon
            priors = (1.0 - epsilon) * priors + epsilon * noise

        node.actions = actions
        node.priors = priors
        node.child_visits = np.zeros(actions.size, dtype=np.int32)
        node.child_values = np.zeros(actions.size, dtype=np.float64)
        node.children = [None] * actions.size
        node.expanded = True

    def _puct_scores(self, node: Node) -> np.ndarray:
        assert node.child_visits is not None
        assert node.child_values is not None
        assert node.priors is not None
        visits = node.child_visits.astype(np.float64)
        q = np.divide(
            node.child_values,
            visits,
            out=np.zeros_like(node.child_values),
            where=node.child_visits > 0,
        )
        total = float(node.child_visits.sum())
        exploration = (
            self.c_puct
            * node.priors
            * math.sqrt(max(total, 1.0))
            / (1.0 + visits)
        )
        return q + exploration

    def _select_leaf(self) -> tuple[list[tuple[Node, int]], Node, float | None]:
        """Descend PUCT to an unexpanded node or a terminal node.

        Returns the traversed path, the leaf, and a terminal value when no
        neural evaluation is needed. The path is not backed up yet so multiple
        leaves can be evaluated as one GPU/CPU batch.
        """
        node = self.root
        path: list[tuple[Node, int]] = []

        while node.expanded and node.state.status != FINISHED:
            assert node.actions is not None and node.children is not None
            scores = self._puct_scores(node)
            index = int(np.argmax(scores))
            path.append((node, index))
            child = node.children[index]
            if child is None:
                child = Node(node.state.apply_action(int(node.actions[index])))
                node.children[index] = child
            node = child

        if node.state.status == FINISHED:
            if node.terminal_value is None:
                node.terminal_value = node.state.value_for_current_player()
            return path, node, node.terminal_value
        return path, node, None

    def _back_up(self, path: list[tuple[Node, int]], value: float) -> None:
        # Move up the path. Each edge's value is from its parent's perspective.
        v = float(value)
        for parent, index in reversed(path):
            v = -v
            assert parent.child_visits is not None and parent.child_values is not None
            parent.child_visits[index] += 1
            parent.child_values[index] += v

    def _simulate(self) -> None:
        if self.root.terminal_value is not None:
            return
        path, node, terminal = self._select_leaf()
        if terminal is not None:
            self._back_up(path, terminal)
            return
        value, actions, priors = self.evaluator(node.state)
        self._expand(node, actions, priors, add_noise=False)
        self._back_up(path, float(value))

    def run(self, simulations: int | None = None) -> "MCTS":
        count = self.config.simulations if simulations is None else int(simulations)
        if count < 0:
            raise ValueError("simulations must be non-negative.")
        for _ in range(count):
            self._simulate()
        self.simulations_run += count
        return self

    def visit_distribution(self) -> np.ndarray:
        """Full action-count visit distribution (zeros on illegal actions)."""
        distribution = np.zeros(ACTION_COUNT, dtype=np.float64)
        if not self.root.expanded or self.root.actions is None:
            return distribution
        assert self.root.child_visits is not None
        total = float(self.root.child_visits.sum())
        if total > 0.0:
            distribution[self.root.actions] = self.root.child_visits / total
        return distribution

    def root_visit_counts(self) -> tuple[np.ndarray, np.ndarray]:
        if self.root.actions is None or self.root.child_visits is None:
            return np.empty(0, dtype=np.int32), np.empty(0, dtype=np.int32)
        return self.root.actions.copy(), self.root.child_visits.copy()

    def select_action(
        self,
        temperature: float = 0.0,
        rng: np.random.Generator | None = None,
    ) -> int:
        if self.root.actions is None or self.root.child_visits is None:
            raise ValueError("The root has no legal actions (the game is finished).")
        assert self.root.priors is not None
        visits = self.root.child_visits.astype(np.float64)
        total = float(visits.sum())
        if total <= 0.0:
            # No simulations: fall back to the (noise-free or noisy) prior.
            if rng is None:
                return int(self.root.actions[int(np.argmax(self.root.priors))])
            return int(
                rng.choice(self.root.actions, p=self.root.priors / self.root.priors.sum())
            )

        if temperature <= 1e-8:
            # Visit counts are integers; the tiny prior term only breaks exact ties.
            index = int(np.argmax(visits + 1e-9 * self.root.priors))
            return int(self.root.actions[index])

        inverse_temperature = 1.0 / float(temperature)
        weights = np.power(np.maximum(visits, 0.0), inverse_temperature)
        weight_sum = float(weights.sum())
        if not np.isfinite(weight_sum) or weight_sum <= 0.0:
            weights = self.root.priors / self.root.priors.sum()
        else:
            weights = weights / weight_sum
        if rng is None:
            rng = np.random.default_rng(0)
        index = int(rng.choice(self.root.actions.size, p=weights))
        return int(self.root.actions[index])
