"""Evaluate a checkpoint with deterministic MCTS against the Python baselines.

    python -m training.selfishgenes.evaluate_cli \
        --checkpoint training/runs/az_cpu_v1/best.pt \
        --simulations 64 --games-per-colour 2 --opponents random sage
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import torch

from .evaluation import evaluate_model
from .model import ModelConfig, build_model


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--checkpoint", required=True)
    parser.add_argument("--simulations", type=int, default=64)
    parser.add_argument("--c-puct", type=float, default=2.0)
    parser.add_argument("--games-per-colour", type=int, default=2)
    parser.add_argument("--opponents", nargs="+", default=["random", "sage"])
    parser.add_argument("--seed", type=int, default=424242)
    parser.add_argument(
        "--random-opening-plies",
        type=int,
        default=0,
        help=(
            "Play this many uniformly random legal opening plies first (even). "
            "White games use one extra ply so the model is still to move."
        ),
    )
    parser.add_argument("--json-out", default=None)
    args = parser.parse_args()

    checkpoint = torch.load(args.checkpoint, map_location="cpu", weights_only=False)
    if checkpoint.get("format") != "selfishgenes-az-checkpoint-v1":
        raise ValueError(f"{args.checkpoint} is not an AlphaZero training checkpoint.")
    model = build_model(ModelConfig.from_mapping(checkpoint["model_config"]))
    model.load_state_dict(checkpoint["state_dict"])
    model.eval()
    result = evaluate_model(
        model,
        {
            "simulations": args.simulations,
            "c_puct": args.c_puct,
            "games_per_opponent_per_colour": args.games_per_colour,
            "opponents": args.opponents,
            "seed": args.seed,
            "random_opening_plies": args.random_opening_plies,
        },
    )
    summary = {
        "checkpoint": str(args.checkpoint),
        "iteration": checkpoint.get("iteration"),
        "checkpointBestEvalScore": checkpoint.get("best_eval_score"),
        "checkpointBestIteration": checkpoint.get("best_iteration"),
        "evaluation": result,
    }
    print(json.dumps(summary, indent=2))
    if args.json_out:
        path = Path(args.json_out)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
