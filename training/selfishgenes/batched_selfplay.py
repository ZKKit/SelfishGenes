"""Batched MCTS self-play for GPU inference.

The ordinary self-play path evaluates one leaf at a time in CPU worker
processes. This module advances several independent searches in lockstep and
passes all non-terminal leaves from one simulation step to the model as one
batch. That batching is what makes a GPU worthwhile for this small network.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Iterable

import numpy as np
import torch

from .mcts import MCTS
from .model import ModelConfig, PolicyValueNet, build_model
from .rules import (
    FINISHED,
    PLAYING,
    REASON_TEXT,
    WINNER_TEXT,
    GameState,
    encode_state,
    initial_state,
)
from .selfplay import GameSamples, SelfPlayConfig


class BatchTorchEvaluator:
    """Evaluate a list of positions in one model forward pass."""

    def __init__(self, model: PolicyValueNet, device: str | torch.device) -> None:
        self.device = torch.device(device)
        self.model = model.to(self.device).eval()
        if self.device.type == "cuda":
            torch.backends.cudnn.benchmark = True

    def evaluate_states(
        self, states: list[GameState]
    ) -> list[tuple[float, np.ndarray, np.ndarray]]:
        if not states:
            return []
        planes = np.stack([encode_state(state) for state in states]).astype(
            np.float32, copy=False
        )
        inputs = torch.from_numpy(planes).to(self.device)
        with torch.inference_mode():
            logits_tensor, values_tensor = self.model(inputs)
        logits = logits_tensor.detach().to("cpu", dtype=torch.float64).numpy()
        values = values_tensor.detach().to("cpu", dtype=torch.float64).numpy()

        results: list[tuple[float, np.ndarray, np.ndarray]] = []
        for index, state in enumerate(states):
            actions = state.legal_actions()
            if len(actions) == 0:
                raise ValueError("Cannot evaluate a non-terminal state without legal actions.")
            legal_logits = logits[index, actions]
            legal_logits = legal_logits - np.max(legal_logits)
            probabilities = np.exp(legal_logits)
            probabilities = probabilities / probabilities.sum()
            results.append(
                (float(values[index]), actions, probabilities.astype(np.float32))
            )
        return results


@dataclass
class _ActiveGame:
    seed: int
    rng: np.random.Generator
    state: GameState
    planes: list[np.ndarray]
    policies: list[np.ndarray]
    players: list[int]


def play_selfplay_games_batched(
    evaluator: BatchTorchEvaluator,
    seeds: Iterable[int],
    config: SelfPlayConfig,
    progress_callback: Callable[[int], None] | None = None,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, list[dict[str, Any]]]:
    """Run independent self-play games with one batched forward per MCTS step."""
    seed_list = [int(seed) for seed in seeds]
    games = [
        _ActiveGame(
            seed=seed,
            rng=np.random.default_rng(seed),
            state=initial_state(),
            planes=[],
            policies=[],
            players=[],
        )
        for seed in seed_list
    ]
    results: list[GameSamples | None] = [None] * len(games)
    active = list(range(len(games)))
    mcts_config = config.to_mcts_config()

    while active:
        root_evaluations = evaluator.evaluate_states([games[index].state for index in active])
        searches: list[MCTS] = []
        for game_index, (_value, actions, priors) in zip(active, root_evaluations):
            def root_only_evaluator(
                _state: GameState,
                actions: np.ndarray = actions,
                priors: np.ndarray = priors,
            ) -> tuple[float, np.ndarray, np.ndarray]:
                return 0.0, actions, priors

            searches.append(
                MCTS(
                    games[game_index].state,
                    root_only_evaluator,
                    mcts_config,
                    add_noise=True,
                    rng=games[game_index].rng,
                )
            )

        for _ in range(config.simulations):
            pending: list[tuple[int, list[tuple[Any, int]], Any]] = []
            for search_index, search in enumerate(searches):
                path, leaf, terminal_value = search._select_leaf()
                if terminal_value is not None:
                    search._back_up(path, terminal_value)
                else:
                    pending.append((search_index, path, leaf))

            if pending:
                leaf_evaluations = evaluator.evaluate_states(
                    [leaf.state for _, _, leaf in pending]
                )
                for (search_index, path, leaf), (value, actions, priors) in zip(
                    pending, leaf_evaluations
                ):
                    search = searches[search_index]
                    search._expand(leaf, actions, priors, add_noise=False)
                    search._back_up(path, float(value))

        for search_index, game_index in enumerate(active):
            game = games[game_index]
            search = searches[search_index]
            move_index = len(game.players)
            temperature = (
                config.opening_temperature
                if move_index < config.temperature_moves
                else config.late_temperature
            )
            action = search.select_action(temperature=temperature, rng=game.rng)
            policy = search.visit_distribution()
            game.planes.append(encode_state(game.state))
            game.policies.append(policy.astype(np.float32))
            game.players.append(game.state.turn)
            game.state = game.state.apply_action(action)

        still_active: list[int] = []
        for game_index in active:
            game = games[game_index]
            if game.state.status == PLAYING:
                still_active.append(game_index)
                continue
            if game.state.status != FINISHED or game.state.winner not in WINNER_TEXT:
                raise RuntimeError("Self-play game ended without a valid result.")
            winner = game.state.winner
            values = np.array(
                [
                    0.0
                    if winner == 0
                    else (1.0 if winner == player + 1 else -1.0)
                    for player in game.players
                ],
                dtype=np.float32,
            )
            results[game_index] = GameSamples(
                planes=np.stack(game.planes).astype(np.float32, copy=False),
                policies=np.stack(game.policies).astype(np.float32, copy=False),
                values=values,
                stats={
                    "plies": len(game.players),
                    "completed_rounds": game.state.round,
                    "winner": WINNER_TEXT[winner],
                    "reason": REASON_TEXT[game.state.reason],
                    "seed": game.seed,
                },
            )
            if progress_callback is not None:
                progress_callback(1)
        active = still_active

    completed = [result for result in results if result is not None]
    return (
        np.concatenate([game.planes for game in completed], axis=0),
        np.concatenate([game.policies for game in completed], axis=0),
        np.concatenate([game.values for game in completed], axis=0),
        [game.stats for game in completed],
    )


def generate_selfplay_gpu(
    model: PolicyValueNet,
    model_config: ModelConfig,
    selfplay_config: SelfPlayConfig,
    seeds: list[int],
    weights_path: Path,
    device: str = "cuda",
    progress_callback: Callable[[int], None] | None = None,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, list[dict[str, Any]]]:
    """Generate one iteration's games using batched inference on a GPU."""
    # Keep the normal CPU-side weights artifact for compatibility with the
    # existing trainer and for resuming/exporting elsewhere.
    torch.save(model.state_dict(), weights_path)
    inference_model = build_model(model_config)
    state_dict = torch.load(weights_path, map_location="cpu", weights_only=True)
    inference_model.load_state_dict(state_dict)
    evaluator = BatchTorchEvaluator(inference_model, device)
    return play_selfplay_games_batched(evaluator, seeds, selfplay_config, progress_callback)
