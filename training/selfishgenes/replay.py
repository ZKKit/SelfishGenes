"""Replay buffer with on-the-fly D4 symmetry augmentation."""

from __future__ import annotations

from collections import deque

import numpy as np

from .rules import ACTION_COUNT, BOARD_SIZE
from .symmetry import ACTION_INV, SPATIAL_INV


class ReplayBuffer:
    def __init__(self, capacity_games: int, seed: int, augment: bool = True) -> None:
        if capacity_games <= 0:
            raise ValueError("capacity_games must be positive.")
        self.capacity_games = int(capacity_games)
        self.games: deque[tuple[np.ndarray, np.ndarray, np.ndarray]] = deque(
            maxlen=self.capacity_games
        )
        self.rng = np.random.default_rng(seed)
        self.augment = augment

    def add_game(self, planes: np.ndarray, policies: np.ndarray, values: np.ndarray) -> None:
        planes = np.asarray(planes, dtype=np.float32)
        policies = np.asarray(policies, dtype=np.float32)
        values = np.asarray(values, dtype=np.float32).reshape(-1)
        if planes.ndim != 4 or planes.shape[1:] != (4, BOARD_SIZE, BOARD_SIZE):
            raise ValueError(f"Unexpected planes shape {planes.shape}.")
        if policies.ndim != 2 or policies.shape[1] != ACTION_COUNT:
            raise ValueError(f"Unexpected policies shape {policies.shape}.")
        if not (len(planes) == len(policies) == len(values)):
            raise ValueError("planes, policies, and values must have the same length.")
        self.games.append((planes, policies, values))

    @property
    def total_examples(self) -> int:
        return sum(len(game[2]) for game in self.games)

    def sample_batch(
        self, batch_size: int, rng: np.random.Generator | None = None
    ) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        if not self.games:
            raise ValueError("Cannot sample from an empty replay buffer.")
        generator = self.rng if rng is None else rng
        lengths = np.fromiter((len(game[2]) for game in self.games), dtype=np.int64)
        cumulative = np.cumsum(lengths)
        total = int(cumulative[-1])

        flat_indices = generator.integers(0, total, size=int(batch_size))
        game_indices = np.searchsorted(cumulative, flat_indices, side="right")
        previous = np.concatenate(([0], cumulative[:-1]))
        offsets = flat_indices - previous[game_indices]

        planes_batch = np.empty(
            (batch_size, 4, BOARD_SIZE, BOARD_SIZE), dtype=np.float32
        )
        policy_batch = np.empty((batch_size, ACTION_COUNT), dtype=np.float32)
        value_batch = np.empty(batch_size, dtype=np.float32)
        games = list(self.games)

        for row in range(int(batch_size)):
            game_planes, game_policies, game_values = games[int(game_indices[row])]
            offset = int(offsets[row])
            symmetry = int(generator.integers(0, 8)) if self.augment else 0
            flat_planes = game_planes[offset].reshape(4, -1)
            planes_batch[row] = flat_planes[:, SPATIAL_INV[symmetry]].reshape(
                4, BOARD_SIZE, BOARD_SIZE
            )
            policy_batch[row] = game_policies[offset][ACTION_INV[symmetry]]
            value_batch[row] = game_values[offset]

        return planes_batch, policy_batch, value_batch

    def state_summary(self) -> dict[str, int]:
        return {
            "games": len(self.games),
            "examples": self.total_examples,
            "capacity_games": self.capacity_games,
        }

    def save(self, path: str) -> None:
        if self.games:
            lengths = np.fromiter((len(game[2]) for game in self.games), dtype=np.int64)
            planes = np.concatenate([game[0] for game in self.games], axis=0)
            policies = np.concatenate([game[1] for game in self.games], axis=0)
            values = np.concatenate([game[2] for game in self.games], axis=0)
        else:
            lengths = np.zeros(0, dtype=np.int64)
            planes = np.zeros((0, 4, BOARD_SIZE, BOARD_SIZE), dtype=np.float32)
            policies = np.zeros((0, ACTION_COUNT), dtype=np.float32)
            values = np.zeros(0, dtype=np.float32)
        np.savez_compressed(
            path, lengths=lengths, planes=planes, policies=policies, values=values
        )

    def load(self, path: str) -> None:
        with np.load(path) as data:
            lengths = data["lengths"].astype(np.int64)
            planes = data["planes"].astype(np.float32)
            policies = data["policies"].astype(np.float32)
            values = data["values"].astype(np.float32)
        self.games.clear()
        offset = 0
        for length in lengths.tolist():
            self.add_game(
                planes[offset : offset + length],
                policies[offset : offset + length],
                values[offset : offset + length],
            )
            offset += length
