from __future__ import annotations

import torch

from training.selfishgenes.evaluation import evaluate_model, play_eval_game
from training.selfishgenes.model import ModelConfig, TorchEvaluator, build_model


def test_deterministic_evaluation_returns_wdl_and_score():
    torch.manual_seed(4)
    model = build_model(
        ModelConfig(channels=16, blocks=1, groups=4, value_hidden=16)
    ).eval()
    evaluator = TorchEvaluator(model)
    result = evaluate_model(
        model,
        {
            "simulations": 2,
            "c_puct": 2.0,
            "games_per_opponent_per_colour": 1,
            "opponents": ["random"],
            "seed": 1234,
        },
    )
    assert result["games"] == 2
    assert result["wins"] + result["draws"] + result["losses"] == 2
    assert 0.0 <= result["score"] <= 1.0
    assert result["per_opponent"]["random"]["games"] == 2
    assert len(result["results"]) == 2
    assert {game["model_colour"] for game in result["results"]} == {"black", "white"}
    assert all(game["plies"] > 0 for game in result["results"])
    assert all(
        game["winner"] in {"A", "B", "draw"} for game in result["results"]
    )

    first = play_eval_game(evaluator, 0, lambda state, rng: int(state.legal_actions()[0]), 99, 2, 2.0)
    second = play_eval_game(evaluator, 0, lambda state, rng: int(state.legal_actions()[0]), 99, 2, 2.0)
    assert first == second


def test_randomized_openings_are_reproducible_and_colour_balanced():
    torch.manual_seed(4)
    model = build_model(
        ModelConfig(channels=16, blocks=1, groups=4, value_hidden=16)
    ).eval()
    evaluator = TorchEvaluator(model)
    deterministic_opponent = lambda state, rng: int(state.legal_actions()[0])

    for colour in (0, 1):
        plies = 2 + colour
        first = play_eval_game(
            evaluator, colour, deterministic_opponent, 77, 2, opening_plies=plies
        )
        second = play_eval_game(
            evaluator, colour, deterministic_opponent, 77, 2, opening_plies=plies
        )
        assert first == second
        assert first["opening_plies"] == plies
        assert len(first["opening_actions"]) == plies

    result = evaluate_model(
        model,
        {
            "simulations": 2,
            "games_per_opponent_per_colour": 1,
            "opponents": ["random"],
            "seed": 1234,
            "random_opening_plies": 2,
        },
    )
    assert result["random_opening_plies"] == 2
    assert [game["opening_plies"] for game in result["results"]] == [2, 3]
    assert all(len(game["opening_actions"]) > 0 for game in result["results"])
