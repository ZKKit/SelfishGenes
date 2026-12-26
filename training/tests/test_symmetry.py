from __future__ import annotations

import numpy as np

from training.selfishgenes.rules import (
    CELL_COUNT,
    GameState,
    encode_state,
    initial_state,
)
from training.selfishgenes.symmetry import (
    ACTION_INV,
    ACTION_MAP,
    CELL_MAP,
    SPATIAL_INV,
    augment_planes_and_policy,
    transform_action,
    transform_board,
)


def test_symmetry_tables_are_bijections_and_include_the_identity():
    assert CELL_MAP.shape == (8, CELL_COUNT)
    assert ACTION_MAP.shape == (8, CELL_COUNT * 8)
    assert np.array_equal(CELL_MAP[0], np.arange(CELL_COUNT))
    assert np.array_equal(ACTION_MAP[0], np.arange(CELL_COUNT * 8))
    for symmetry in range(8):
        assert len(np.unique(CELL_MAP[symmetry])) == CELL_COUNT
        assert len(np.unique(ACTION_MAP[symmetry])) == CELL_COUNT * 8
        assert np.array_equal(np.sort(SPATIAL_INV[symmetry]), np.arange(CELL_COUNT))
        assert np.array_equal(np.sort(ACTION_INV[symmetry]), np.arange(CELL_COUNT * 8))


def test_board_and_action_symmetries_commute_with_the_rules():
    rng = np.random.default_rng(9)
    state = initial_state()

    for _ in range(12):
        actions = state.legal_actions()
        action = int(actions[int(rng.integers(0, len(actions)))])
        child = state.apply_action(action, validate=True)

        for symmetry in range(8):
            transformed = GameState(
                board=transform_board(state.board, symmetry),
                turn=state.turn,
                round=state.round,
                status=state.status,
                winner=state.winner,
                reason=state.reason,
            )
            transformed_action = transform_action(action, symmetry)
            assert transformed_action in transformed.legal_actions()
            transformed_child = transformed.apply_action(transformed_action, validate=True)

            assert np.array_equal(
                transform_board(child.board, symmetry), transformed_child.board
            )
            assert transformed_child.turn == child.turn
            assert transformed_child.round == child.round
            assert transformed_child.status == child.status
            assert transformed_child.winner == child.winner
            assert transformed_child.reason == child.reason

        state = child
        if state.is_finished:
            break


def test_augmentation_moves_planes_and_policy_to_the_transformed_action():
    state = initial_state()
    action = int(state.legal_actions()[5])
    policy = np.zeros(CELL_COUNT * 8, dtype=np.float32)
    policy[action] = 1.0
    planes = encode_state(state)

    for symmetry in range(8):
        new_planes, new_policy = augment_planes_and_policy(planes, policy, symmetry)
        transformed = GameState(
            board=transform_board(state.board, symmetry),
            turn=state.turn,
            round=state.round,
        )
        assert np.array_equal(new_planes, encode_state(transformed))
        assert new_policy[transform_action(action, symmetry)] == 1.0
        assert float(new_policy.sum()) == 1.0
