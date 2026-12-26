"""Small handcrafted baseline agents for Python-side evaluation."""

from __future__ import annotations

from typing import Callable

import numpy as np

from .rules import (
    BLACK,
    BOARD_SIZE,
    CANCER,
    FINISHED,
    WHITE,
    WIN_DRAW,
    GameState,
    evolve_board,
)

AgentFn = Callable[[GameState, np.random.Generator], int]

TERMINAL_SCORE = 1_000_000_000.0
EPSILON = 1e-9
SAGE_DEPTH = 2
ORACLE_DEPTH = 4
ORACLE_BEAM_WIDTH = 48
# Selective depth-4 search: deeper oracle nodes recurse only into the best
# statically ordered continuations. This keeps the Python validation baseline
# close to the browser agent while remaining practical on CPU.
ORACLE_BRANCH_WIDTH = 4


def _adjacent_sum(mask: np.ndarray) -> np.ndarray:
    """Moore-neighbour sum of a bounded square boolean/float mask."""
    grid = np.asarray(mask, dtype=np.float32).reshape(BOARD_SIZE, BOARD_SIZE)
    padded = np.zeros((BOARD_SIZE + 2, BOARD_SIZE + 2), dtype=np.float32)
    padded[1:-1, 1:-1] = grid
    total = np.zeros((BOARD_SIZE, BOARD_SIZE), dtype=np.float32)
    for dr in range(3):
        for dc in range(3):
            if dr == 1 and dc == 1:
                continue
            total += padded[dr : dr + BOARD_SIZE, dc : dc + BOARD_SIZE]
    return total


def evaluate_settled_board(board: np.ndarray, perspective: int) -> float:
    """Python mirror of src/ai/evaluate.ts: material, mobility, cancer contact."""
    cells = np.asarray(board, dtype=np.uint8).reshape(BOARD_SIZE, BOARD_SIZE)
    own_value = BLACK if perspective == 0 else WHITE
    opponent_value = WHITE if perspective == 0 else BLACK
    own_mask = cells == own_value
    opponent_mask = cells == opponent_value
    empty_mask = cells == 0
    cancer_mask = cells == CANCER

    empty_adjacent = _adjacent_sum(empty_mask)
    cancer_adjacent = _adjacent_sum(cancer_mask)

    own = int(own_mask.sum())
    opponent = int(opponent_mask.sum())
    own_mobility = float(empty_adjacent[own_mask].sum())
    opponent_mobility = float(empty_adjacent[opponent_mask].sum())
    own_contacts = float(cancer_adjacent[own_mask].sum())
    opponent_contacts = float(cancer_adjacent[opponent_mask].sum())

    return (
        100.0 * (own - opponent)
        + 3.5 * (own_mobility - opponent_mobility)
        + 2.5 * (own_contacts - opponent_contacts)
    )


def terminal_score(state: GameState, perspective: int) -> float:
    if state.status != FINISHED:
        raise ValueError("terminal_score requires a finished state.")
    if state.winner == WIN_DRAW:
        return 0.0
    return TERMINAL_SCORE if state.winner == perspective + 1 else -TERMINAL_SCORE


def evaluate_for_perspective(state: GameState, perspective: int) -> float:
    """Mirror TS evaluatePosition: pending-Life projection when it is B's turn."""
    if state.status == FINISHED:
        return terminal_score(state, perspective)
    board = evolve_board(state.board) if state.turn == 1 else state.board
    return evaluate_settled_board(board, perspective)


def random_agent(state: GameState, rng: np.random.Generator) -> int:
    actions = state.legal_actions()
    return int(actions[_random_index(rng, len(actions))])


def _random_index(rng: np.random.Generator, count: int) -> int:
    """Match the TypeScript ``chooseRandom`` mapping of one uniform float."""
    return min(count - 1, int(rng.random() * count))


def _search_value(
    state: GameState,
    depth: int,
    alpha: float,
    beta: float,
    branch_width: int | None = None,
) -> float:
    """Depth-limited negamax with alpha-beta pruning, from side-to-move's view."""
    if state.status == FINISHED:
        return terminal_score(state, state.turn)
    if depth <= 0:
        return evaluate_for_perspective(state, state.turn)

    actions = state.legal_actions()
    if len(actions) == 0:
        raise RuntimeError("Non-terminal position has no legal moves.")
    children = [
        (
            child,
            evaluate_for_perspective(child, state.turn),
        )
        for action in actions
        for child in (state.apply_action(int(action), validate=False),)
    ]
    children.sort(key=lambda item: -item[1])
    if branch_width is not None and depth > 1:
        children = children[:branch_width]

    best = -float("inf")
    for child, order in children:
        # At depth one, order is already the exact static leaf score.
        value = (
            order
            if depth == 1
            else -_search_value(child, depth - 1, -beta, -alpha, branch_width)
        )
        if value > best:
            best = value
        if best > alpha:
            alpha = best
        if alpha >= beta:
            break
    return best


def _choose_by_search(
    state: GameState,
    rng: np.random.Generator,
    depth: int,
    beam_width: int | None,
) -> int:
    """Shared root search mirroring the TypeScript baseline implementation."""
    actions = state.legal_actions()
    if len(actions) == 1:
        return int(actions[0])
    root = state.turn

    ranked: list[tuple[int, GameState, float]] = []
    for action in actions:
        child = state.apply_action(int(action), validate=False)
        if child.status == FINISHED and terminal_score(child, root) > 0:
            return int(action)
        ranked.append((int(action), child, evaluate_for_perspective(child, root)))
    ranked.sort(key=lambda candidate: -candidate[2])
    candidates = ranked if beam_width is None else ranked[:beam_width]

    best_score = -float("inf")
    best_actions: list[int] = []
    alpha = -float("inf")
    for action, child, _one_ply_score in candidates:
        if child.status == FINISHED:
            score = terminal_score(child, root)
        else:
            score = -_search_value(
                child,
                depth - 1,
                -float("inf"),
                -alpha,
                None if beam_width is None else ORACLE_BRANCH_WIDTH,
            )
        if score > best_score + EPSILON:
            best_score = score
            best_actions = [action]
            alpha = score

    if not best_actions:
        raise RuntimeError("Search did not produce a legal move.")
    return int(best_actions[_random_index(rng, len(best_actions))])


def sage_agent(state: GameState, rng: np.random.Generator) -> int:
    """Depth-2 minimax baseline mirroring the Sage browser agent."""
    return _choose_by_search(state, rng, SAGE_DEPTH, None)


def oracle_agent(state: GameState, rng: np.random.Generator) -> int:
    """Depth-4 alpha-beta baseline mirroring the TypeScript Oracle agent."""
    return _choose_by_search(state, rng, ORACLE_DEPTH, ORACLE_BEAM_WIDTH)


def get_baseline(name: str) -> AgentFn:
    if name == "random":
        return random_agent
    if name == "sage":
        return sage_agent
    if name == "oracle":
        return oracle_agent
    raise KeyError(f"Unknown baseline agent: {name}")
