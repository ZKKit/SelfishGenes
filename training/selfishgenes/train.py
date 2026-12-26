"""AlphaZero-style training loop for SelfishGenes.

Usage (from the repository root, using the training virtual environment):
    python -m training.selfishgenes.train --config training/configs/az_cpu_v1.json
    python -m training.selfishgenes.train --resume training/runs/az_cpu_v1/latest.pt

Each iteration generates self-play games with MCTS + Dirichlet noise, adds them
to a replay buffer, trains the policy/value network, periodically evaluates
deterministic MCTS play against the handcrafted baselines, and writes
checkpoints and a JSONL metrics log.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import random
import sys
import time
from collections import Counter
from concurrent.futures import ProcessPoolExecutor, as_completed
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Mapping

import numpy as np
import torch
import torch.nn.functional as F
from tqdm import tqdm

from .evaluation import evaluate_model
from .batched_selfplay import generate_selfplay_gpu
from .model import ModelConfig, PolicyValueNet, TorchEvaluator, build_model
from .replay import ReplayBuffer
from .selfplay import SelfPlayConfig, play_selfplay_game, selfplay_worker

CHECKPOINT_FORMAT = "selfishgenes-az-checkpoint-v1"

DEFAULT_CONFIG: dict[str, Any] = {
    "run_name": "az_cpu",
    "run_dir": None,
    "seed": 20261221,
    "threads": 12,
    "model": {
        "input_channels": 4,
        "channels": 64,
        "blocks": 4,
        "groups": 8,
        "value_hidden": 64,
        "policy_channels": 8,
    },
    "selfplay": {
        "games_per_iteration": 24,
        "workers": 12,
        "simulations": 64,
        "c_puct": 2.0,
        "dirichlet_alpha": 0.3,
        "dirichlet_epsilon": 0.25,
        "temperature_moves": 24,
        "opening_temperature": 1.0,
        "late_temperature": 0.2,
    },
    "training": {
        "iterations": 12,
        "batch_size": 128,
        "steps_per_iteration": 80,
        "learning_rate": 0.0015,
        "min_learning_rate": 0.0002,
        "lr_schedule": "cosine",
        "weight_decay": 0.0001,
        "value_loss_weight": 1.0,
        "policy_loss_weight": 1.0,
        "grad_clip": 2.0,
        "replay_capacity_games": 120,
        "min_buffer_examples": 512,
        "augment_symmetries": True,
        "save_buffer": True,
    },
    "evaluation": {
        "enabled": True,
        "every": 2,
        "simulations": 64,
        "c_puct": 2.0,
        "games_per_opponent_per_colour": 2,
        "opponents": ["random", "sage"],
        "seed": 424242,
    },
}


def deep_merge(base: Mapping[str, Any], override: Mapping[str, Any]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key, value in base.items():
        if isinstance(value, Mapping):
            child = override.get(key)
            result[key] = deep_merge(value, child if isinstance(child, Mapping) else {})
        else:
            result[key] = deepcopy(override.get(key, value))
    for key, value in override.items():
        if key not in result:
            result[key] = deepcopy(value)
    return result


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--config",
        default="training/configs/az_cpu_v1.json",
        help="Path to a training config JSON (default: %(default)s).",
    )
    parser.add_argument("--run-dir", default=None, help="Override the run directory.")
    parser.add_argument("--iterations", type=int, default=None, help="Override total iterations.")
    parser.add_argument("--games", type=int, default=None, help="Override self-play games per iteration.")
    parser.add_argument("--simulations", type=int, default=None, help="Override self-play MCTS simulations.")
    parser.add_argument("--steps", type=int, default=None, help="Override training steps per iteration.")
    parser.add_argument("--workers", type=int, default=None, help="Override self-play worker processes.")
    parser.add_argument(
        "--device",
        choices=("cpu", "cuda"),
        default="cpu",
        help="Self-play device. cuda uses batched leaf evaluation; training stays on CPU.",
    )
    parser.add_argument("--eval-every", type=int, default=None, help="Override evaluation interval.")
    parser.add_argument("--seed", type=int, default=None, help="Override base seed.")
    parser.add_argument("--threads", type=int, default=None, help="Override torch CPU threads in the trainer.")
    parser.add_argument("--resume", default=None, help="Resume from a checkpoint path.")
    parser.add_argument("--no-eval", action="store_true", help="Disable evaluation in this run.")
    parser.add_argument(
        "--max-hours",
        type=float,
        default=None,
        help="Stop cleanly after the current iteration once this wall-clock budget is reached.",
    )
    parser.add_argument(
        "--reset-best",
        action="store_true",
        help="When resuming, clear the stored best score so a new evaluation protocol starts fresh.",
    )
    parser.add_argument(
        "--progress",
        action=argparse.BooleanOptionalAction,
        default=True,
        help="Show training progress bars (default: on; use --no-progress to hide).",
    )
    return parser.parse_args()


def load_config(args: argparse.Namespace) -> tuple[dict[str, Any], Path]:
    path = Path(args.config)
    raw = json.loads(path.read_text(encoding="utf-8"))
    config = deep_merge(DEFAULT_CONFIG, raw)
    if args.iterations is not None:
        config["training"]["iterations"] = args.iterations
    if args.games is not None:
        config["selfplay"]["games_per_iteration"] = args.games
    if args.simulations is not None:
        config["selfplay"]["simulations"] = args.simulations
    if args.steps is not None:
        config["training"]["steps_per_iteration"] = args.steps
    if args.workers is not None:
        config["selfplay"]["workers"] = args.workers
    if args.eval_every is not None:
        config["evaluation"]["every"] = args.eval_every
    if args.seed is not None:
        config["seed"] = args.seed
    if args.threads is not None:
        config["threads"] = args.threads
    if args.no_eval:
        config["evaluation"]["enabled"] = False

    run_dir_text = args.run_dir or config.get("run_dir") or f"training/runs/{config['run_name']}"
    run_dir = Path(run_dir_text)
    return config, run_dir


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def save_checkpoint(
    path: Path,
    model: PolicyValueNet,
    optimizer: torch.optim.Optimizer,
    iteration: int,
    config: Mapping[str, Any],
    model_config: ModelConfig,
    best_eval_score: float,
    best_iteration: int | None,
) -> None:
    payload = {
        "format": CHECKPOINT_FORMAT,
        "iteration": int(iteration),
        "model_config": model_config.to_dict(),
        "config": dict(config),
        "state_dict": model.state_dict(),
        "optimizer_state_dict": optimizer.state_dict(),
        "best_eval_score": float(best_eval_score),
        "best_iteration": best_iteration,
        "saved_at": utc_now(),
    }
    temp_path = path.with_suffix(path.suffix + ".tmp")
    torch.save(payload, temp_path)
    os.replace(temp_path, path)


def generate_selfplay(
    model: PolicyValueNet,
    model_config: ModelConfig,
    selfplay_config: SelfPlayConfig,
    seeds: list[int],
    workers: int,
    weights_path: Path,
    progress_callback: Callable[[int], None] | None = None,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, list[dict[str, Any]]]:
    """Generate games in parallel worker processes (or in-process for 1 worker)."""
    torch.save(model.state_dict(), weights_path)
    if workers <= 1 or len(seeds) <= 1:
        evaluator = TorchEvaluator(model)
        games = []
        for seed in seeds:
            games.append(play_selfplay_game(evaluator, int(seed), selfplay_config))
            if progress_callback is not None:
                progress_callback(1)
        return (
            np.concatenate([game.planes for game in games], axis=0),
            np.concatenate([game.policies for game in games], axis=0),
            np.concatenate([game.values for game in games], axis=0),
            [game.stats for game in games],
        )

    chunks = [list(chunk) for chunk in np.array_split(np.array(seeds, dtype=np.int64), min(workers, len(seeds)))]
    payloads = [
        {
            "weights_path": str(weights_path),
            "model_config": model_config.to_dict(),
            "selfplay_config": selfplay_config.to_dict(),
            "seeds": [int(seed) for seed in chunk],
        }
        for chunk in chunks
        if len(chunk) > 0
    ]
    results: list[dict[str, Any] | None] = [None] * len(payloads)
    with ProcessPoolExecutor(max_workers=min(workers, len(payloads))) as pool:
        futures = {
            pool.submit(selfplay_worker, payload): index
            for index, payload in enumerate(payloads)
        }
        for future in as_completed(futures):
            index = futures[future]
            results[index] = future.result()
            if progress_callback is not None:
                progress_callback(len(payloads[index]["seeds"]))
    completed_results = [result for result in results if result is not None]
    return (
        np.concatenate([result["planes"] for result in completed_results], axis=0),
        np.concatenate([result["policies"] for result in completed_results], axis=0),
        np.concatenate([result["values"] for result in completed_results], axis=0),
        [stat for result in completed_results for stat in result["stats"]],
    )


def summarize_selfplay(
    stats: list[dict[str, Any]], planes: np.ndarray, policies: np.ndarray
) -> dict[str, Any]:
    winners = Counter(str(stat["winner"]) for stat in stats)
    reasons = Counter(str(stat["reason"]) for stat in stats)
    plies = [int(stat["plies"]) for stat in stats]
    # Mean maximum visit fraction: how concentrated MCTS policies are at the root.
    max_policy = policies.max(axis=1) if len(policies) else np.zeros(0)
    return {
        "games": len(stats),
        "examples": int(len(planes)),
        "avg_plies": float(np.mean(plies)) if plies else 0.0,
        "winners": dict(winners),
        "reasons": dict(reasons),
        "mean_max_visit_fraction": float(np.mean(max_policy)) if len(max_policy) else 0.0,
    }


def training_learning_rate(training_config: Mapping[str, Any], iteration: int, total: int) -> float:
    base = float(training_config["learning_rate"])
    minimum = float(training_config.get("min_learning_rate", base * 0.1))
    schedule = str(training_config.get("lr_schedule", "constant")).lower()
    if schedule != "cosine" or total <= 1:
        return base
    progress = min(1.0, max(0.0, (iteration - 1) / float(total - 1)))
    return minimum + 0.5 * (base - minimum) * (1.0 + math.cos(math.pi * progress))


def train_network(
    model: PolicyValueNet,
    optimizer: torch.optim.Optimizer,
    buffer: ReplayBuffer,
    training_config: Mapping[str, Any],
    learning_rate: float,
    steps: int | None = None,
    step_callback: Callable[[float, float, float], None] | None = None,
) -> dict[str, float]:
    batch_size = int(training_config["batch_size"])
    step_count = int(steps if steps is not None else training_config["steps_per_iteration"])
    if buffer.total_examples < int(training_config.get("min_buffer_examples", 1)):
        return {
            "steps": 0,
            "loss": 0.0,
            "policy_loss": 0.0,
            "value_loss": 0.0,
            "learning_rate": learning_rate,
        }
    for group in optimizer.param_groups:
        group["lr"] = learning_rate
    model.train()
    policy_weight = float(training_config.get("policy_loss_weight", 1.0))
    value_weight = float(training_config.get("value_loss_weight", 1.0))
    grad_clip = float(training_config.get("grad_clip", 2.0))

    totals = {"loss": 0.0, "policy_loss": 0.0, "value_loss": 0.0}
    for _ in range(step_count):
        planes_np, policies_np, values_np = buffer.sample_batch(batch_size)
        planes = torch.from_numpy(planes_np)
        target_policy = torch.from_numpy(policies_np)
        target_value = torch.from_numpy(values_np)

        logits, value = model(planes)
        log_probs = F.log_softmax(logits, dim=-1)
        policy_loss = -(target_policy * log_probs).sum(dim=-1).mean()
        value_loss = F.mse_loss(value, target_value)
        loss = policy_weight * policy_loss + value_weight * value_loss

        optimizer.zero_grad(set_to_none=True)
        loss.backward()
        if grad_clip > 0:
            torch.nn.utils.clip_grad_norm_(model.parameters(), grad_clip)
        optimizer.step()

        totals["loss"] += float(loss.detach())
        totals["policy_loss"] += float(policy_loss.detach())
        totals["value_loss"] += float(value_loss.detach())
        if step_callback is not None:
            step_callback(
                float(loss.detach()),
                float(policy_loss.detach()),
                float(value_loss.detach()),
            )

    divider = max(1, step_count)
    return {
        "steps": step_count,
        "loss": totals["loss"] / divider,
        "policy_loss": totals["policy_loss"] / divider,
        "value_loss": totals["value_loss"] / divider,
        "learning_rate": learning_rate,
    }


def main() -> None:
    run_started_at = time.perf_counter()
    args = parse_args()
    if args.device == "cuda" and not torch.cuda.is_available():
        raise SystemExit("--device cuda requested, but CUDA is not available in this Python environment.")
    config, run_dir = load_config(args)
    run_dir.mkdir(parents=True, exist_ok=True)
    (run_dir / "config.json").write_text(
        json.dumps(config, indent=2, sort_keys=True) + "\n", encoding="utf-8"
    )
    metrics_path = run_dir / "metrics.jsonl"

    seed = int(config["seed"])
    random.seed(seed)
    np.random.seed(seed % 0x1_0000_0000)
    torch.manual_seed(seed)
    threads = max(1, int(config.get("threads", 12)))
    torch.set_num_threads(threads)
    try:
        torch.set_num_interop_threads(1)
    except RuntimeError:
        pass

    model_config = ModelConfig.from_mapping(config["model"])
    model_config.validate()
    model = build_model(model_config)
    optimizer = torch.optim.AdamW(
        model.parameters(),
        lr=float(config["training"]["learning_rate"]),
        weight_decay=float(config["training"].get("weight_decay", 0.0)),
    )
    buffer = ReplayBuffer(
        capacity_games=int(config["training"]["replay_capacity_games"]),
        seed=seed ^ 0x5EED,
        augment=bool(config["training"].get("augment_symmetries", True)),
    )
    selfplay_config = SelfPlayConfig.from_mapping(config["selfplay"])
    total_iterations = int(config["training"]["iterations"])
    start_iteration = 0
    best_eval_score = -1.0
    best_iteration: int | None = None

    if args.resume:
        checkpoint = torch.load(args.resume, map_location="cpu", weights_only=False)
        if checkpoint.get("format") != CHECKPOINT_FORMAT:
            raise ValueError(f"{args.resume} is not a {CHECKPOINT_FORMAT} checkpoint.")
        checkpoint_model_config = ModelConfig.from_mapping(checkpoint["model_config"])
        if checkpoint_model_config != model_config:
            raise ValueError("The checkpoint's model config does not match this training config.")
        model.load_state_dict(checkpoint["state_dict"])
        optimizer.load_state_dict(checkpoint["optimizer_state_dict"])
        start_iteration = int(checkpoint["iteration"])
        best_eval_score = float(checkpoint.get("best_eval_score", -1.0))
        best_iteration = checkpoint.get("best_iteration")
        if args.reset_best:
            best_eval_score = -1.0
            best_iteration = None
        buffer_path = run_dir / "buffer.npz"
        if buffer_path.exists():
            buffer.load(str(buffer_path))
        print(
            f"Resumed from {args.resume} at iteration {start_iteration}; "
            f"best_eval_score={best_eval_score:.4f}; buffer examples={buffer.total_examples}",
            flush=True,
        )

    device_description = (
        f"cuda ({torch.cuda.get_device_name(0)}; batched self-play inference, CPU training)"
        if args.device == "cuda"
        else "cpu"
    )
    print(
        f"Run directory: {run_dir.resolve()}\n"
        f"Model: {model_config.to_dict()} ({model.parameter_count():,} parameters)\n"
        f"Threads: {threads}; workers: {config['selfplay']['workers']}; "
        f"iterations: {start_iteration + 1}..{total_iterations}\n"
            f"Device: {device_description}; PyTorch {torch.__version__}",
            flush=True,
        )
    if args.max_hours is not None:
        print(
            f"Time budget: {args.max_hours:.2f} h (stops cleanly after the iteration in progress at the deadline).",
            flush=True,
        )
    weights_path = run_dir / "weights_selfplay.pt"
    log_path = run_dir / "train.log"
    log_file = log_path.open("a", encoding="utf-8")
    progress_enabled = bool(args.progress)
    progress_file = sys.stderr

    def log_line(text: str) -> None:
        if progress_enabled:
            tqdm.write(text, file=progress_file)
        else:
            print(text, flush=True)
        log_file.write(text + "\n")
        log_file.flush()

    iteration_bar = tqdm(
        total=total_iterations,
        initial=start_iteration,
        desc="Training iterations",
        unit="iter",
        position=0,
        leave=True,
        dynamic_ncols=True,
        file=progress_file,
        disable=not progress_enabled,
    )
    if best_iteration is not None:
        iteration_bar.set_postfix(best=f"{best_eval_score:.3f}@{best_iteration}", refresh=True)

    final_iteration = start_iteration
    stopped_by_time = False
    for iteration in range(start_iteration + 1, total_iterations + 1):
        iteration_started = time.perf_counter()
        game_count = int(config["selfplay"]["games_per_iteration"])
        seeds = [seed + iteration * 100_000 + index for index in range(game_count)]

        selfplay_bar = tqdm(
            total=game_count,
            desc=f"Self-play {iteration}",
            unit="game",
            position=1,
            leave=False,
            dynamic_ncols=True,
            file=progress_file,
            disable=not progress_enabled,
        )
        selfplay_started = time.perf_counter()
        if args.device == "cuda":
            planes, policies, values, stats = generate_selfplay_gpu(
                model,
                model_config,
                selfplay_config,
                seeds,
                weights_path,
                progress_callback=selfplay_bar.update,
            )
        else:
            planes, policies, values, stats = generate_selfplay(
                model,
                model_config,
                selfplay_config,
                seeds,
                int(config["selfplay"]["workers"]),
                weights_path,
                progress_callback=selfplay_bar.update,
            )
        selfplay_seconds = time.perf_counter() - selfplay_started
        selfplay_bar.close()
        offset = 0
        for stat in stats:
            count = int(stat["plies"])
            buffer.add_game(
                planes[offset : offset + count],
                policies[offset : offset + count],
                values[offset : offset + count],
            )
            offset += count
        if offset != len(planes):
            raise RuntimeError("Self-play example count does not match game stats.")
        selfplay_summary = summarize_selfplay(stats, planes, policies)
        selfplay_summary["seconds"] = selfplay_seconds

        learning_rate = training_learning_rate(
            config["training"], iteration, total_iterations
        )
        training_started = time.perf_counter()
        train_bar = tqdm(
            total=int(config["training"]["steps_per_iteration"]),
            desc=f"Train {iteration}",
            unit="step",
            position=1,
            leave=False,
            dynamic_ncols=True,
            file=progress_file,
            disable=not progress_enabled,
        )

        def on_train_step(loss: float, policy_loss: float, value_loss: float) -> None:
            train_bar.set_postfix(
                loss=f"{loss:.3f}",
                p=f"{policy_loss:.3f}",
                v=f"{value_loss:.3f}",
                refresh=False,
            )
            train_bar.update(1)

        training_summary = train_network(
            model,
            optimizer,
            buffer,
            config["training"],
            learning_rate,
            step_callback=on_train_step if progress_enabled else None,
        )
        training_seconds = time.perf_counter() - training_started
        train_bar.close()
        training_summary["seconds"] = training_seconds

        evaluation: dict[str, Any] | None = None
        eval_config = config.get("evaluation", {})
        eval_every = max(1, int(eval_config.get("every", 2)))
        do_eval = bool(eval_config.get("enabled", True)) and (
            iteration % eval_every == 0 or iteration == total_iterations
        )
        if do_eval:
            eval_started = time.perf_counter()
            eval_games = (
                2
                * int(eval_config.get("games_per_opponent_per_colour", 1))
                * len(eval_config.get("opponents", []))
            )
            eval_bar = tqdm(
                total=eval_games,
                desc=f"Evaluate {iteration}",
                unit="game",
                position=1,
                leave=False,
                dynamic_ncols=True,
                file=progress_file,
                disable=not progress_enabled,
            )
            evaluation = evaluate_model(
                model,
                eval_config,
                progress_callback=eval_bar.update if progress_enabled else None,
            )
            evaluation["seconds"] = time.perf_counter() - eval_started
            eval_bar.close()
            evaluation["best"] = False
            if evaluation["score"] > best_eval_score + 1e-9:
                best_eval_score = float(evaluation["score"])
                best_iteration = iteration
                evaluation["best"] = True
                save_checkpoint(
                    run_dir / "best.pt",
                    model,
                    optimizer,
                    iteration,
                    config,
                    model_config,
                    best_eval_score,
                    best_iteration,
                )

        save_checkpoint(
            run_dir / "latest.pt",
            model,
            optimizer,
            iteration,
            config,
            model_config,
            best_eval_score,
            best_iteration,
        )
        if config["training"].get("save_buffer", True):
            buffer.save(str(run_dir / "buffer.npz"))
        model.eval()

        record: dict[str, Any] = {
            "iteration": iteration,
            "total_iterations": total_iterations,
            "selfplay": selfplay_summary,
            "training": training_summary,
            "buffer": buffer.state_summary(),
            "best_eval_score": best_eval_score,
            "best_iteration": best_iteration,
            "elapsed_seconds": time.perf_counter() - iteration_started,
            "timestamp": utc_now(),
        }
        if evaluation is not None:
            record["evaluation"] = evaluation
        with metrics_path.open("a", encoding="utf-8") as metrics_file:
            metrics_file.write(json.dumps(record, sort_keys=True) + "\n")

        line = (
            f"[iter {iteration:03d}/{total_iterations:03d}] "
            f"selfplay {selfplay_summary['games']}g/{selfplay_summary['examples']}ex "
            f"avgPly {selfplay_summary['avg_plies']:.1f} "
            f"W{selfplay_summary['winners']} | "
            f"loss {training_summary['loss']:.4f} "
            f"(p {training_summary['policy_loss']:.4f}, v {training_summary['value_loss']:.4f}) "
            f"| buffer {buffer.total_examples}ex"
        )
        if evaluation is not None:
            line += (
                f" | eval {evaluation['score']:.3f} "
                f"(best {best_eval_score:.3f} @{best_iteration})"
            )
        line += (
            f" | selfplay {selfplay_seconds:.1f}s train {training_seconds:.1f}s "
            f"total {record['elapsed_seconds']:.1f}s"
        )
        log_line(line)
        if best_iteration is not None:
            iteration_bar.set_postfix(
                best=f"{best_eval_score:.3f}@{best_iteration}", refresh=False
            )
        iteration_bar.update(1)
        final_iteration = iteration
        if (
            args.max_hours is not None
            and time.perf_counter() - run_started_at >= args.max_hours * 3600.0
        ):
            stopped_by_time = True
            log_line(
                f"[time budget] Reached {args.max_hours:.2f} h after iteration {iteration}; stopping cleanly."
            )
            break

    log_file.close()
    iteration_bar.close()
    status = "stopped by time budget" if stopped_by_time else "finished"
    print(
        f"Training {status} after iteration {final_iteration}. latest={run_dir / 'latest.pt'} best={run_dir / 'best.pt'} "
        f"(best eval score {best_eval_score:.4f} at iteration {best_iteration})",
        flush=True,
    )


if __name__ == "__main__":
    main()
