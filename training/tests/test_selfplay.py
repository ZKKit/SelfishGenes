from __future__ import annotations

from pathlib import Path

import numpy as np
import torch

from training.selfishgenes.model import ModelConfig, TorchEvaluator, build_model
from training.selfishgenes.replay import ReplayBuffer
from training.selfishgenes.rules import ACTION_COUNT, BOARD_SIZE, WIN_DRAW, WINNER_TEXT
from training.selfishgenes.selfplay import (
    SelfPlayConfig,
    play_selfplay_game,
    selfplay_worker,
)


def tiny_model(seed: int = 0):
    torch.manual_seed(seed)
    return build_model(ModelConfig(channels=16, blocks=1, groups=4, value_hidden=16)).eval()


def local_temp_file(name: str) -> Path:
    directory = Path(__file__).parent / ".test-output"
    directory.mkdir(exist_ok=True)
    path = directory / name
    if path.exists():
        path.unlink()
    return path


def test_one_selfplay_game_produces_aligned_training_arrays():
    model = tiny_model()
    evaluator = TorchEvaluator(model)
    config = SelfPlayConfig(
        simulations=4,
        c_puct=1.5,
        dirichlet_alpha=0.3,
        dirichlet_epsilon=0.25,
        temperature_moves=12,
        opening_temperature=1.0,
        late_temperature=0.2,
    )
    game = play_selfplay_game(evaluator, seed=5, config=config)
    n = game.stats["plies"]
    assert game.planes.shape == (n, 4, BOARD_SIZE, BOARD_SIZE)
    assert game.policies.shape == (n, ACTION_COUNT)
    assert game.values.shape == (n,)
    assert np.allclose(game.policies.sum(axis=1), 1.0, atol=1e-5)
    assert np.all(game.policies >= 0)
    assert game.stats["winner"] in ("A", "B", "draw")
    assert set(np.unique(game.values)).issubset({-1.0, 0.0, 1.0})

    winner = game.stats["winner"]
    for index, value in enumerate(game.values):
        if winner == "draw":
            assert value == 0.0
        else:
            player_won = (index % 2 == 0 and winner == "A") or (
                index % 2 == 1 and winner == "B"
            )
            assert value == (1.0 if player_won else -1.0)


def test_replay_buffer_samples_shapes_capacity_and_save_load():
    buffer = ReplayBuffer(capacity_games=2, seed=3, augment=True)
    rng = np.random.default_rng(1)
    for game_index in range(3):
        planes = rng.random((5, 4, BOARD_SIZE, BOARD_SIZE)).astype(np.float32)
        policies = rng.random((5, ACTION_COUNT)).astype(np.float32)
        policies /= policies.sum(axis=1, keepdims=True)
        values = rng.choice(np.array([-1.0, 0.0, 1.0], dtype=np.float32), size=5)
        buffer.add_game(planes, policies, values)
    assert len(buffer.games) == 2
    assert buffer.total_examples == 10

    plane_batch, policy_batch, value_batch = buffer.sample_batch(24)
    assert plane_batch.shape == (24, 4, BOARD_SIZE, BOARD_SIZE)
    assert policy_batch.shape == (24, ACTION_COUNT)
    assert value_batch.shape == (24,)
    assert np.allclose(policy_batch.sum(axis=1), 1.0, atol=1e-5)
    assert np.all(np.isfinite(plane_batch))
    assert set(np.unique(value_batch)).issubset({-1.0, 0.0, 1.0})

    path = local_temp_file("buffer.npz")
    buffer.save(str(path))
    restored = ReplayBuffer(capacity_games=2, seed=99, augment=False)
    restored.load(str(path))
    assert restored.total_examples == buffer.total_examples
    for left, right in zip(buffer.games, restored.games):
        assert np.array_equal(left[0], right[0])
        assert np.array_equal(left[1], right[1])
        assert np.array_equal(left[2], right[2])


def test_worker_entry_point_loads_weights_and_returns_training_data():
    model = tiny_model(3)
    weights_path = local_temp_file("weights.pt")
    torch.save(model.state_dict(), weights_path)
    payload = {
        "weights_path": str(weights_path),
        "model_config": model.config.to_dict(),
        "selfplay_config": SelfPlayConfig(simulations=2).to_dict(),
        "seeds": [11, 12],
    }
    result = selfplay_worker(payload)
    assert len(result["stats"]) == 2
    total = sum(int(stat["plies"]) for stat in result["stats"])
    assert result["planes"].shape == (total, 4, BOARD_SIZE, BOARD_SIZE)
    assert result["policies"].shape == (total, ACTION_COUNT)
    assert result["values"].shape == (total,)
