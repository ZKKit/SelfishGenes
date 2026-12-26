"""Evaluate a trained network (with deterministic MCTS) against baselines."""

from __future__ import annotations

from typing import Any, Callable, Mapping

import numpy as np

from .baselines import AgentFn, get_baseline
from .mcts import MCTS, MCTSConfig, Evaluator
from .model import TorchEvaluator
from .rules import (
    FINISHED,
    MAX_ROUNDS,
    PLAYING,
    REASON_TEXT,
    WINNER_TEXT,
    GameState,
    initial_state,
)


def play_eval_game(
    model_evaluator: Evaluator,
    model_color: int,
    opponent: AgentFn,
    seed: int,
    simulations: int,
    c_puct: float = 2.0,
    opening_plies: int = 0,
) -> dict[str, Any]:
    """Play one game with deterministic MCTS for the model.

    ``opening_plies`` optionally replaces the fixed opening with uniformly
    random legal moves drawn from a seed-derived RNG. ``opening_plies`` must
    leave the side to move equal to ``model_color`` when used. Evaluation code
    uses an even count for Black and the next odd count for White so both
    sides receive the same kind of randomized opening.
    """
    opening_plies = int(opening_plies)
    if opening_plies < 0:
        raise ValueError("opening_plies must be non-negative.")
    rng = np.random.default_rng(seed)
    opponent_rng = np.random.default_rng(seed ^ 0x9E3779B9)
    opening_rng = np.random.default_rng(seed ^ 0x51F15EED)
    config = MCTSConfig(
        simulations=simulations,
        c_puct=c_puct,
        dirichlet_alpha=0.3,
        dirichlet_epsilon=0.0,
    )
    state = initial_state()
    plies = 0
    opening_actions: list[int] = []

    for _ in range(opening_plies):
        if state.status != PLAYING:
            break
        actions = state.legal_actions()
        action = int(actions[opening_rng.integers(len(actions))])
        state = state.apply_action(action)
        opening_actions.append(action)
        plies += 1
    if opening_actions and state.status == PLAYING and state.turn != model_color:
        raise ValueError(
            "opening_plies leaves the wrong side to move for model_color; "
            "use an even count for Black and an odd count for White."
        )

    while state.status == PLAYING:
        if state.turn == model_color:
            search = MCTS(state, model_evaluator, config, add_noise=False)
            search.run(simulations)
            action = search.select_action(temperature=0.0)
        else:
            action = int(opponent(state, opponent_rng))
        state = state.apply_action(action)
        plies += 1
        if plies > 2 * MAX_ROUNDS + 1:
            raise RuntimeError("Evaluation game did not terminate.")

    if state.status != FINISHED:
        raise RuntimeError("Evaluation game has no result.")
    return {
        "winner": WINNER_TEXT[state.winner],
        "reason": REASON_TEXT[state.reason],
        "plies": plies,
        "completed_rounds": state.round,
        "seed": seed,
        "opening_plies": len(opening_actions),
        "opening_actions": opening_actions,
    }


def evaluate_model(
    model: Any,
    eval_config: Mapping[str, Any],
    progress_callback: Callable[[], None] | None = None,
) -> dict[str, Any]:
    """Round-robin evaluation against configured baseline agents.

    Returns an overall score in [0, 1] (win=1, draw=0.5, loss=0) plus per-
    opponent and per-colour W/D/L counts. Ties in score are possible; the
    trainer only replaces its best checkpoint on a strict improvement.
    """
    evaluator = TorchEvaluator(model)
    simulations = int(eval_config.get("simulations", 64))
    c_puct = float(eval_config.get("c_puct", 2.0))
    games_per_colour = int(eval_config.get("games_per_opponent_per_colour", 1))
    base_seed = int(eval_config.get("seed", 424242))
    random_opening_plies = int(eval_config.get("random_opening_plies", 0))
    if random_opening_plies < 0 or random_opening_plies % 2:
        raise ValueError("random_opening_plies must be a non-negative even number.")
    opponent_names = list(eval_config.get("opponents", ["random", "sage"]))

    total_wins = total_draws = total_losses = 0
    per_opponent: dict[str, Any] = {}
    game_results: list[dict[str, Any]] = []

    for opponent_index, opponent_name in enumerate(opponent_names):
        opponent = get_baseline(str(opponent_name))
        wins = draws = losses = 0
        by_colour: dict[str, dict[str, int]] = {}
        for colour in (0, 1):
            colour_label = "black" if colour == 0 else "white"
            colour_wins = colour_draws = colour_losses = 0
            for game_index in range(games_per_colour):
                seed = base_seed + opponent_index * 10_000 + colour * 1_000 + game_index
                opening_plies = (
                    random_opening_plies + colour if random_opening_plies else 0
                )
                result = play_eval_game(
                    evaluator,
                    colour,
                    opponent,
                    seed,
                    simulations,
                    c_puct,
                    opening_plies=opening_plies,
                )
                model_winner = "A" if colour == 0 else "B"
                if result["winner"] == "draw":
                    colour_draws += 1
                    draws += 1
                elif result["winner"] == model_winner:
                    colour_wins += 1
                    wins += 1
                else:
                    colour_losses += 1
                    losses += 1
                game_results.append(
                    {
                        "opponent": str(opponent_name),
                        "model_colour": colour_label,
                        **result,
                    }
                )
                if progress_callback is not None:
                    progress_callback()
            by_colour[colour_label] = {
                "wins": colour_wins,
                "draws": colour_draws,
                "losses": colour_losses,
            }
        games = wins + draws + losses
        per_opponent[str(opponent_name)] = {
            "games": games,
            "wins": wins,
            "draws": draws,
            "losses": losses,
            "score": (wins + 0.5 * draws) / games if games else 0.0,
            "by_colour": by_colour,
        }
        total_wins += wins
        total_draws += draws
        total_losses += losses

    total_games = total_wins + total_draws + total_losses
    score = (total_wins + 0.5 * total_draws) / total_games if total_games else 0.0
    return {
        "score": score,
        "games": total_games,
        "wins": total_wins,
        "draws": total_draws,
        "losses": total_losses,
        "per_opponent": per_opponent,
        "results": game_results,
        "simulations": simulations,
        "random_opening_plies": random_opening_plies,
    }
