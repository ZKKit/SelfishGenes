"""Export a trained checkpoint to a browser-ready ONNX model + metadata."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import numpy as np
import torch

from .model import ModelConfig, build_model
from .rules import ACTION_COUNT, BOARD_SIZE, MAX_ROUNDS, encode_state, initial_state
from .symmetry import transform_board
from .rules import GameState


def export_checkpoint(
    checkpoint_path: str,
    onnx_path: str,
    metadata_path: str,
    *,
    simulations: int = 48,
    c_puct: float = 2.0,
    name: str = "Lineage",
) -> dict[str, Any]:
    checkpoint_file = Path(checkpoint_path)
    onnx_file = Path(onnx_path)
    metadata_file = Path(metadata_path)
    onnx_file.parent.mkdir(parents=True, exist_ok=True)
    metadata_file.parent.mkdir(parents=True, exist_ok=True)

    checkpoint = torch.load(checkpoint_file, map_location="cpu", weights_only=False)
    if checkpoint.get("format") != "selfishgenes-az-checkpoint-v1":
        raise ValueError(f"{checkpoint_path} is not a training checkpoint.")
    model_config = ModelConfig.from_mapping(checkpoint["model_config"])
    model = build_model(model_config)
    model.load_state_dict(checkpoint["state_dict"])
    model.eval()

    dummy = torch.zeros((1, 4, BOARD_SIZE, BOARD_SIZE), dtype=torch.float32)
    export_kwargs = {
        "input_names": ["input"],
        "output_names": ["policy_logits", "value"],
        "opset_version": 18,
        "dynamic_axes": None,
        "do_constant_folding": True,
    }
    try:
        torch.onnx.export(
            model, (dummy,), str(onnx_file), dynamo=False, **export_kwargs
        )
    except Exception as legacy_error:  # pragma: no cover - exporter-version fallback
        print(f"Legacy ONNX exporter failed ({legacy_error}); retrying with dynamo=True.")
        torch.onnx.export(
            model,
            (dummy,),
            str(onnx_file),
            dynamo=True,
            external_data=False,
            **{k: v for k, v in export_kwargs.items() if k not in {"dynamic_axes", "do_constant_folding"}},
        )

    # Verify the exported graph against PyTorch with ONNX Runtime CPU.
    import onnxruntime as ort

    session = ort.InferenceSession(str(onnx_file), providers=["CPUExecutionProvider"])
    output_names = [output.name for output in session.get_outputs()]

    checks: list[dict[str, float]] = []
    states = [initial_state()]
    rng = np.random.default_rng(123)
    current = initial_state()
    for _ in range(8):
        actions = current.legal_actions()
        current = current.apply_action(int(actions[int(rng.integers(0, len(actions)))]))
        states.append(current)
        if current.is_finished:
            break
    # Also check several board orientations, covering spatial asymmetry.
    states.extend(
        GameState(
            board=transform_board(state.board, symmetry),
            turn=state.turn,
            round=state.round,
            status=state.status,
            winner=state.winner,
            reason=state.reason,
        )
        for symmetry in range(1, 8)
        for state in [states[0]]
    )

    for state in states:
        x = torch.from_numpy(encode_state(state)).unsqueeze(0)
        with torch.inference_mode():
            reference_logits, reference_value = model(x)
        onnx_outputs = session.run(output_names, {"input": x.numpy()})
        onnx_logits = np.asarray(onnx_outputs[0], dtype=np.float32)
        onnx_value = np.asarray(onnx_outputs[1], dtype=np.float32).reshape(-1)
        max_logit_error = float(
            np.max(np.abs(onnx_logits - reference_logits.detach().numpy()))
        )
        value_error = float(abs(onnx_value[0] - reference_value.detach().numpy()[0]))
        checks.append(
            {"max_logit_error": max_logit_error, "value_error": value_error}
        )
        if max_logit_error > 1e-4 or value_error > 1e-5:
            raise RuntimeError(
                "Exported ONNX model disagrees with PyTorch: "
                f"logits {max_logit_error}, value {value_error}"
            )

    metadata = {
        "format": "selfishgenes-model-v1",
        "id": "lineage",
        "name": name,
        "modelFile": onnx_file.name,
        "checkpoint": str(checkpoint_path).replace("\\", "/"),
        "trainingIteration": int(checkpoint.get("iteration", 0)),
        "modelConfig": model_config.to_dict(),
        "search": {
            "simulations": int(simulations),
            "cPuct": float(c_puct),
            "temperature": 0.0,
        },
        "encoding": {
            "inputShape": [1, 4, BOARD_SIZE, BOARD_SIZE],
            "inputChannels": [
                "own_cells",
                "opponent_cells",
                "cancer_cells",
                f"round/{MAX_ROUNDS}",
            ],
            "perspective": "side_to_move",
            "actionLayout": "from_square * 8 + direction_index",
            "directions": [
                [-1, -1],
                [-1, 0],
                [-1, 1],
                [0, -1],
                [0, 1],
                [1, -1],
                [1, 0],
                [1, 1],
            ],
            "actionCount": ACTION_COUNT,
            "policyOutput": "policy_logits",
            "valueOutput": "value",
            "valuePerspective": "side_to_move",
        },
        "training": {
            "bestEvalScore": float(checkpoint.get("best_eval_score", 0.0)),
            "bestIteration": checkpoint.get("best_iteration"),
        },
        "verification": {
            "onnxruntime": ort.__version__,
            "samplesChecked": len(checks),
            "maxLogitError": max(check["max_logit_error"] for check in checks),
            "maxValueError": max(check["value_error"] for check in checks),
        },
    }
    metadata_file.write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")
    print(
        f"Exported {onnx_file} ({onnx_file.stat().st_size:,} bytes) and {metadata_file}. "
        f"ONNX parity: max logit error {metadata['verification']['maxLogitError']:.2e}, "
        f"max value error {metadata['verification']['maxValueError']:.2e}."
    )
    return metadata


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--checkpoint", required=True)
    parser.add_argument("--out", default="public/models/lineage.onnx")
    parser.add_argument("--meta", default="public/models/lineage.json")
    parser.add_argument("--simulations", type=int, default=48)
    parser.add_argument("--c-puct", type=float, default=2.0)
    parser.add_argument("--name", default="Lineage")
    args = parser.parse_args()
    export_checkpoint(
        args.checkpoint,
        args.out,
        args.meta,
        simulations=args.simulations,
        c_puct=args.c_puct,
        name=args.name,
    )


if __name__ == "__main__":
    main()
