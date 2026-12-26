"""MCTS self-play game generation and multiprocessing workers."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any, Iterable, Mapping

import numpy as np
import torch

from .mcts import MCTS, MCTSConfig, Evaluator
from .model import ModelConfig, TorchEvaluator, build_model
from .rules import (
    ACTION_COUNT,
    BOARD_SIZE,
    FINISHED,
    MAX_ROUNDS,
    PLAYING,
    REASON_TEXT,
    WINNER_TEXT,
    encode_state,
    initial_state,
)


@dataclass(frozen=True)
class SelfPlayConfig:
    simulations: int = 64
    c_puct: float = 2.0
    dirichlet_alpha: float = 0.3
    dirichlet_epsilon: float = 0.25
    temperature_moves: int = 24
    opening_temperature: float = 1.0
    late_temperature: float = 0.2

    def to_mcts_config(self) -> MCTSConfig:
        return MCTSConfig(
            simulations=self.simulations,
            c_puct=self.c_puct,
            dirichlet_alpha=self.dirichlet_alpha,
            dirichlet_epsilon=self.dirichlet_epsilon,
        )

    def to_dict(self) -> dict[str, float | int]:
        return asdict(self)

    @classmethod
    def from_mapping(cls, raw: Mapping[str, Any]) -> "SelfPlayConfig":
        return cls(
            simulations=int(raw.get("simulations", 64)),
            c_puct=float(raw.get("c_puct", 2.0)),
            dirichlet_alpha=float(raw.get("dirichlet_alpha", 0.3)),
            dirichlet_epsilon=float(raw.get("dirichlet_epsilon", 0.25)),
            temperature_moves=int(raw.get("temperature_moves", 24)),
            opening_temperature=float(raw.get("opening_temperature", 1.0)),
            late_temperature=float(raw.get("late_temperature", 0.2)),
        )


@dataclass
class GameSamples:
    planes: np.ndarray  # [N, 4, 15, 15] float32
    policies: np.ndarray  # [N, 1800] float32 (MCTS visit distribution)
    values: np.ndarray  # [N] float32 (z from the side-to-move's perspective)
    stats: dict[str, Any]


def play_selfplay_game(
    evaluator: Evaluator,
    seed: int,
    config: SelfPlayConfig = SelfPlayConfig(),
) -> GameSamples:
    """Play one game with Dirichlet root noise and temperature-controlled moves."""
    rng = np.random.default_rng(seed)
    mcts_config = config.to_mcts_config()
    state = initial_state()
    planes: list[np.ndarray] = []
    policies: list[np.ndarray] = []
    players: list[int] = []

    while state.status == PLAYING:
        move_index = len(players)
        search = MCTS(state, evaluator, mcts_config, add_noise=True, rng=rng)
        search.run(config.simulations)
        policy = search.visit_distribution()
        temperature = (
            config.opening_temperature
            if move_index < config.temperature_moves
            else config.late_temperature
        )
        action = search.select_action(temperature=temperature, rng=rng)

        planes.append(encode_state(state))
        policies.append(policy.astype(np.float32))
        players.append(state.turn)
        state = state.apply_action(action)
        if len(players) > 2 * MAX_ROUNDS + 1:
            raise RuntimeError("Self-play game did not terminate within the rules horizon.")

    if state.status != FINISHED or state.winner not in WINNER_TEXT:
        raise RuntimeError("Self-play game ended without a valid result.")
    winner = state.winner
    values = np.array(
        [
            0.0 if winner == 0 else (1.0 if winner == player + 1 else -1.0)
            for player in players
        ],
        dtype=np.float32,
    )
    stats = {
        "plies": len(players),
        "completed_rounds": state.round,
        "winner": WINNER_TEXT[winner],
        "reason": REASON_TEXT[state.reason],
        "seed": int(seed),
    }
    return GameSamples(
        planes=np.stack(planes).astype(np.float32, copy=False),
        policies=np.stack(policies).astype(np.float32, copy=False),
        values=values,
        stats=stats,
    )


def play_selfplay_games(
    evaluator: Evaluator, seeds: Iterable[int], config: SelfPlayConfig
) -> tuple[np.ndarray, np.ndarray, np.ndarray, list[dict[str, Any]]]:
    games = [play_selfplay_game(evaluator, int(seed), config) for seed in seeds]
    return (
        np.concatenate([game.planes for game in games], axis=0),
        np.concatenate([game.policies for game in games], axis=0),
        np.concatenate([game.values for game in games], axis=0),
        [game.stats for game in games],
    )


def selfplay_worker(payload: dict[str, Any]) -> dict[str, Any]:
    """Process-pool entry point: load weights once, generate assigned games."""
    torch.set_num_threads(1)
    model_config = ModelConfig.from_mapping(payload["model_config"])
    selfplay_config = SelfPlayConfig.from_mapping(payload["selfplay_config"])
    model = build_model(model_config)
    state_dict = torch.load(
        payload["weights_path"], map_location="cpu", weights_only=True
    )
    model.load_state_dict(state_dict)
    model.eval()
    evaluator = TorchEvaluator(model)
    planes, policies, values, stats = play_selfplay_games(
        evaluator, payload["seeds"], selfplay_config
    )
    return {
        "planes": planes,
        "policies": policies,
        "values": values,
        "stats": stats,
    }
