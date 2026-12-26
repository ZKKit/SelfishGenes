from __future__ import annotations

import numpy as np
import torch

from training.selfishgenes.batched_selfplay import (
    BatchTorchEvaluator,
    play_selfplay_games_batched,
)
from training.selfishgenes.model import ModelConfig, TorchEvaluator, build_model
from training.selfishgenes.rules import ACTION_COUNT, BOARD_SIZE
from training.selfishgenes.selfplay import SelfPlayConfig, play_selfplay_game


def tiny_model(seed: int = 0):
    torch.manual_seed(seed)
    return build_model(
        ModelConfig(channels=16, blocks=1, groups=4, value_hidden=16)
    ).eval()


def test_batched_selfplay_matches_the_sequential_path_with_batch_one():
    model = tiny_model(4)
    config = SelfPlayConfig(
        simulations=4,
        c_puct=1.5,
        dirichlet_alpha=0.3,
        dirichlet_epsilon=0.25,
        temperature_moves=12,
        opening_temperature=1.0,
        late_temperature=0.2,
    )
    sequential = play_selfplay_game(TorchEvaluator(model), seed=5, config=config)
    planes, policies, values, stats = play_selfplay_games_batched(
        BatchTorchEvaluator(model, "cpu"), [5], config
    )
    assert stats == [sequential.stats]
    assert np.array_equal(planes, sequential.planes)
    assert np.array_equal(policies, sequential.policies)
    assert np.array_equal(values, sequential.values)


def test_batched_selfplay_finishes_multiple_games_and_reports_progress():
    model = tiny_model(7)
    progress: list[int] = []
    planes, policies, values, stats = play_selfplay_games_batched(
        BatchTorchEvaluator(model, "cpu"),
        [11, 12, 13],
        SelfPlayConfig(simulations=2),
        progress_callback=progress.append,
    )
    assert progress == [1, 1, 1]
    assert len(stats) == 3
    assert [stat["seed"] for stat in stats] == [11, 12, 13]
    total = sum(int(stat["plies"]) for stat in stats)
    assert planes.shape == (total, 4, BOARD_SIZE, BOARD_SIZE)
    assert policies.shape == (total, ACTION_COUNT)
    assert values.shape == (total,)
    assert np.allclose(policies.sum(axis=1), 1.0, atol=1e-5)
    assert np.all(policies >= 0)
    assert set(np.unique(values)).issubset({-1.0, 0.0, 1.0})
