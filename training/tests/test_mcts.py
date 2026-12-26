from __future__ import annotations

import numpy as np

from training.selfishgenes.mcts import MCTS, MCTSConfig, uniform_evaluator
from training.selfishgenes.rules import (
    BLACK,
    BOARD_SIZE,
    CANCER,
    CELL_COUNT,
    FINISHED,
    REASON_NO_LEGAL_MOVE,
    WHITE,
    WIN_A,
    GameState,
    action_to_move,
    initial_state,
)


def test_uniform_search_visits_are_legal_normalised_and_deterministic():
    state = initial_state()
    config = MCTSConfig(simulations=40, c_puct=2.0)
    first = MCTS(state, uniform_evaluator, config).run(40)
    second = MCTS(state, uniform_evaluator, config).run(40)

    actions, visits = first.root_visit_counts()
    assert set(actions.tolist()).issubset(set(state.legal_actions().tolist()))
    assert int(visits.sum()) == 40
    assert np.array_equal(first.root.child_visits, second.root.child_visits)
    distribution = first.visit_distribution()
    assert distribution.shape == (CELL_COUNT * 8,)
    assert abs(float(distribution.sum()) - 1.0) < 1e-9
    assert int(np.count_nonzero(distribution)) > 1
    assert np.all(distribution[state.legal_actions()] >= 0)
    assert np.isclose(distribution.sum(), 1.0, atol=1e-12)

    selected = first.select_action(temperature=0.0)
    assert int(selected) in state.legal_actions().tolist()
    assert selected == actions[int(np.argmax(visits))]


def test_terminal_values_backpropagate_with_the_correct_sign():
    # Full board except a single empty square next to the only Black cell.
    # Black can make exactly one move; removing that cell seals White off far
    # away, so the move wins immediately with no Life update.
    board = np.full(CELL_COUNT, CANCER, dtype=np.uint8).reshape(BOARD_SIZE, BOARD_SIZE)
    board[:2, :] = CANCER
    board[0, 1] = BLACK
    board[11:, :] = WHITE
    board[0, 0] = 0
    state = GameState(board=board.reshape(-1), turn=0, round=0)
    actions = state.legal_actions()
    assert len(actions) == 1
    from_square, to_square = action_to_move(int(actions[0]))
    assert (from_square, to_square) == (1, 0)

    search = MCTS(state, uniform_evaluator, MCTSConfig(simulations=8))
    search.run(8)
    assert search.root.child_visits[0] == 8
    assert abs(search.root.child_values[0] / 8 - 1.0) < 1e-9
    assert search.root.children[0] is not None
    assert search.root.children[0].state.status == FINISHED
    assert search.root.children[0].state.winner == WIN_A
    assert search.root.children[0].state.reason == REASON_NO_LEGAL_MOVE
    assert search.select_action(temperature=0.0) == int(actions[0])


def test_root_noise_is_reproducible_and_affects_only_the_root():
    state = initial_state()
    config = MCTSConfig(
        simulations=12,
        c_puct=2.0,
        dirichlet_alpha=0.3,
        dirichlet_epsilon=0.25,
    )
    first = MCTS(state, uniform_evaluator, config, add_noise=True, rng=np.random.default_rng(3)).run(12)
    second = MCTS(state, uniform_evaluator, config, add_noise=True, rng=np.random.default_rng(3)).run(12)
    assert np.allclose(first.root.priors, second.root.priors)
    assert np.array_equal(first.root.child_visits, second.root.child_visits)
    # The root priors are no longer uniform (noise changed them).
    assert float(np.std(first.root.priors)) > 1e-6
    child = first.root.children[int(np.argmax(first.root.child_visits))]
    if child is not None and child.expanded:
        assert np.allclose(child.priors, 1.0 / len(child.priors))


def test_temperature_controls_sampling_and_eval_is_deterministic():
    # With a near-tie visit distribution, temperature=0 always takes the
    # highest-count move while positive temperature can sample others.
    state = initial_state()
    search = MCTS(state, uniform_evaluator, MCTSConfig(simulations=12))
    search.run(12)
    deterministic_a = search.select_action(temperature=0.0)
    deterministic_b = search.select_action(temperature=0.0)
    assert deterministic_a == deterministic_b
    actions = state.legal_actions()
    # Force an exact tie across the first two root actions; temperature 0 must
    # break it with the prior term (uniform priors -> the earlier action).
    search.root.child_visits[:] = 0
    search.root.child_visits[0] = 5
    search.root.child_visits[1] = 5
    assert search.select_action(temperature=0.0) == int(search.root.actions[0])

    rng = np.random.default_rng(11)
    picks = {search.select_action(temperature=1.0, rng=rng) for _ in range(20)}
    assert picks.issubset(set(actions.tolist()))
    assert len(picks) == 2
