from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest

from training.selfishgenes import rules
from training.selfishgenes.rules import (
    ACTION_COUNT,
    BLACK,
    BOARD_SIZE,
    CANCER,
    CELL_COUNT,
    DIRECTIONS,
    FINISHED,
    MAX_ROUNDS,
    PLAYING,
    REASON_EXTINCTION,
    REASON_NO_LEGAL_MOVE,
    REASON_ROUND_LIMIT,
    WHITE,
    WIN_A,
    WIN_B,
    WIN_DRAW,
    GameState,
    action_from_move,
    action_to_move,
    decode_board,
    encode_board,
    encode_state,
    evolve_board,
    initial_board,
    initial_state,
    resolve_after_life,
)

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures" / "engine_parity.json").read_text(encoding="utf-8")
)


def snapshot(state: GameState) -> dict:
    finished = state.status == FINISHED
    return {
        "board": encode_board(state.board),
        "turn": "A" if state.turn == 0 else "B",
        "round": state.round,
        "status": "finished" if finished else "playing",
        "winner": rules.WINNER_TEXT[state.winner] if finished else None,
        "reason": rules.REASON_TEXT[state.reason],
    }


def board_with(*cells: tuple[int, int, int]) -> np.ndarray:
    board = np.zeros(CELL_COUNT, dtype=np.uint8)
    for row, col, value in cells:
        board[row * BOARD_SIZE + col] = value
    return board


def test_action_table_matches_the_canonical_ts_directions():
    assert BOARD_SIZE == 15
    assert CELL_COUNT == 225
    assert ACTION_COUNT == 1800
    assert MAX_ROUNDS == 511
    assert [list(direction) for direction in DIRECTIONS] == FIXTURE["directions"]
    assert FIXTURE["format"] == "selfishgenes-parity-v1"


def test_initial_position_and_legal_move_set_match_the_typescript_engine():
    state = initial_state()
    assert snapshot(state) == FIXTURE["initial"]["state"]
    assert rules.counts(state) == (16, 20, 0)
    actions = state.legal_actions()
    assert actions.tolist() == sorted(actions.tolist())
    assert len(actions) == 78
    moves = [action_to_move(int(action)) for action in actions]
    expected = [(move["from"], move["to"]) for move in FIXTURE["initial"]["legalMoves"]]
    assert moves == expected
    assert all(0 <= action < ACTION_COUNT for action in actions)


def test_state_encoding_is_from_the_side_to_move_perspective():
    state = initial_state()
    planes = encode_state(state)
    assert planes.shape == (4, BOARD_SIZE, BOARD_SIZE)
    assert planes.dtype == np.float32
    assert planes[0].sum() == 16 and planes[1].sum() == 20 and planes[2].sum() == 0
    assert np.all(planes[3] == 0.0)
    # At setup it is Black to move: A's 16 cells are plus shapes in four blocks.
    assert planes[0].sum() == 16
    assert not planes[0, :, [3, 7, 11]].any()
    for row, col in [(1, 0), (0, 1), (2, 1), (1, 2)]:
        assert planes[0, row, col] == 1.0

    action = int(state.legal_actions()[0])
    child = state.apply_action(action, validate=True)
    child_planes = encode_state(child)
    assert child.turn == 1
    # Now White is the side to move: own and opponent planes swap.
    assert child_planes[0].sum() == 20 and child_planes[1].sum() == 16
    assert child_planes[0, 12:15, :].sum() == 20
    assert not child_planes[0, 12:15, [3, 7, 11]].any()
    _, to_square = action_to_move(action)
    to_row, to_col = divmod(to_square, BOARD_SIZE)
    assert child_planes[1, to_row, to_col] == 1.0


def test_every_recorded_move_and_snapshot_matches_the_typescript_engine():
    for game in FIXTURE["games"]:
        state = initial_state()
        assert snapshot(state) == game["states"][0]
        for index, move in enumerate(game["moves"]):
            action = action_from_move(move["from"], move["to"])
            assert action in state.legal_actions()
            state = state.apply_action(action, validate=True)
            assert snapshot(state) == game["states"][index + 1], (
                f"game seed {game['seed']}, ply {index + 1}"
            )
        assert state.status == FINISHED
        assert rules.counts(state) == (
            game["counts"]["black"],
            game["counts"]["white"],
            game["counts"]["cancer"],
        )


@pytest.mark.parametrize("case_index", range(len(FIXTURE["lifeCases"])))
def test_life_updates_match_the_typescript_engine_on_random_boards(case_index):
    case = FIXTURE["lifeCases"][case_index]
    before = decode_board(case["board"])
    assert encode_board(evolve_board(before)) == case["evolved"]


def test_blinker_block_and_birth_parent_composition():
    blinker_h = board_with((6, 5, BLACK), (6, 6, BLACK), (6, 7, BLACK))
    blinker_v = board_with((5, 6, BLACK), (6, 6, BLACK), (7, 6, BLACK))
    assert np.array_equal(evolve_board(blinker_h), blinker_v)
    assert np.array_equal(evolve_board(blinker_v), blinker_h)

    block = board_with((6, 6, WHITE), (6, 7, WHITE), (7, 6, WHITE), (7, 7, WHITE))
    assert np.array_equal(evolve_board(block), block)

    def birth_from(parents: tuple[int, int, int]) -> int:
        board = board_with(
            (4, 4, parents[0]), (4, 5, parents[1]), (4, 6, parents[2])
        )
        return int(evolve_board(board)[5 * BOARD_SIZE + 5])

    assert birth_from((BLACK, BLACK, BLACK)) == BLACK
    assert birth_from((WHITE, WHITE, WHITE)) == WHITE
    assert birth_from((CANCER, CANCER, CANCER)) == CANCER
    for parents in [
        (BLACK, BLACK, WHITE),
        (BLACK, WHITE, WHITE),
        (BLACK, BLACK, CANCER),
        (BLACK, CANCER, CANCER),
        (WHITE, CANCER, CANCER),
        (BLACK, WHITE, CANCER),
        (WHITE, WHITE, CANCER),
    ]:
        assert birth_from(parents) == CANCER


def test_edges_do_not_wrap_and_offboard_actions_are_never_legal():
    corners = board_with(
        (0, 0, BLACK),
        (0, BOARD_SIZE - 1, BLACK),
        (BOARD_SIZE - 1, 0, BLACK),
        (BOARD_SIZE - 1, BOARD_SIZE - 1, BLACK),
    )
    assert not evolve_board(corners).any()
    state = GameState(board=board_with((0, 0, BLACK)), turn=0)
    moves = {action_to_move(int(action)) for action in state.legal_actions()}
    assert moves == {(0, 1), (0, BOARD_SIZE), (0, BOARD_SIZE + 1)}


def test_terminal_order_extinction_then_no_move_then_round_limit():
    empty = np.zeros(CELL_COUNT, dtype=np.uint8)
    draw = resolve_after_life(empty, MAX_ROUNDS)
    assert (draw.status, draw.winner, draw.reason) == (
        FINISHED,
        WIN_DRAW,
        REASON_EXTINCTION,
    )

    only_black = board_with((5, 5, BLACK), (5, 6, BLACK), (6, 5, BLACK), (6, 6, BLACK))
    assert resolve_after_life(only_black, 10).winner == WIN_A
    only_white = board_with((5, 5, WHITE), (5, 6, WHITE), (6, 5, WHITE), (6, 6, WHITE))
    assert resolve_after_life(only_white, 10).winner == WIN_B

    # A full board leaves A no legal move; this precedes the round-511 draw.
    dense = np.zeros((BOARD_SIZE, BOARD_SIZE), dtype=np.uint8)
    dense[:6, :] = BLACK
    dense[6:, :] = WHITE
    blocked = resolve_after_life(dense.reshape(-1), MAX_ROUNDS)
    assert (blocked.status, blocked.winner, blocked.reason) == (
        FINISHED,
        WIN_B,
        REASON_NO_LEGAL_MOVE,
    )
    assert blocked.turn == 0

    # A can move while B is sealed: the next-player check passes and 511 draws.
    sealed = dense.copy()
    for index in np.flatnonzero(sealed == WHITE):
        row, _ = divmod(int(index), BOARD_SIZE)
        if row < 11:
            sealed.reshape(-1)[index] = BLACK
    sealed.reshape(-1)[0] = 0
    allowed = resolve_after_life(sealed.reshape(-1), MAX_ROUNDS)
    assert (allowed.status, allowed.winner, allowed.reason) == (
        FINISHED,
        WIN_DRAW,
        REASON_ROUND_LIMIT,
    )

    blocks = board_with(
        (0, 0, BLACK), (0, 1, BLACK), (1, 0, BLACK), (1, 1, BLACK),
        (10, 10, WHITE), (10, 11, WHITE), (11, 10, WHITE), (11, 11, WHITE),
    )
    playing = resolve_after_life(blocks, MAX_ROUNDS - 1)
    assert (playing.status, playing.round) == (PLAYING, MAX_ROUNDS - 1)
    assert resolve_after_life(blocks, MAX_ROUNDS).reason == REASON_ROUND_LIMIT


def test_a_move_that_seals_white_ends_the_match_before_any_life_tick():
    dense = np.zeros((BOARD_SIZE, BOARD_SIZE), dtype=np.uint8)
    dense[:11, :] = BLACK
    dense[11:, :] = WHITE
    dense[0, 0] = 0
    state = GameState(board=dense.reshape(-1), turn=0, round=0)
    action = action_from_move(1 * BOARD_SIZE + 1, 0)  # B2 -> A1
    child = state.apply_action(action, validate=True)
    assert (child.status, child.winner, child.reason, child.round) == (
        FINISHED,
        WIN_A,
        REASON_NO_LEGAL_MOVE,
        0,
    )
    assert child.turn == 1
    with pytest.raises(ValueError):
        child.apply_action(action)


def test_illegal_actions_are_rejected_when_validation_is_on():
    state = initial_state()
    legal = set(int(action) for action in state.legal_actions())
    illegal = next(action for action in range(0, 200) if action not in legal)
    with pytest.raises(ValueError):
        state.apply_action(illegal, validate=True)
    with pytest.raises(ValueError):
        action_from_move(0, 0)


def test_board_encoding_roundtrip():
    board = initial_board()
    assert decode_board(encode_board(board)).tolist() == board.tolist()
    with pytest.raises(ValueError):
        decode_board("123")
    with pytest.raises(ValueError):
        decode_board("4" * CELL_COUNT)
