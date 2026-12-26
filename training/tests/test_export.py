from __future__ import annotations

from pathlib import Path

import numpy as np
import onnxruntime as ort
import torch
import torch.nn.functional as F

from training.selfishgenes.export import export_checkpoint
from training.selfishgenes.model import ModelConfig, build_model
from training.selfishgenes.rules import ACTION_COUNT, encode_state, initial_state


def test_checkpoint_exports_to_onnx_with_verified_parity():
    directory = Path(__file__).parent / ".test-output"
    directory.mkdir(exist_ok=True)
    checkpoint_path = directory / "export-model.pt"
    onnx_path = directory / "export-model.onnx"
    meta_path = directory / "export-model.json"
    for path in (checkpoint_path, onnx_path, meta_path):
        if path.exists():
            path.unlink()

    torch.manual_seed(12)
    config = ModelConfig(channels=16, blocks=1, groups=4, value_hidden=16)
    model = build_model(config).eval()
    torch.save(
        {
            "format": "selfishgenes-az-checkpoint-v1",
            "iteration": 3,
            "model_config": config.to_dict(),
            "state_dict": model.state_dict(),
            "best_eval_score": 0.5,
            "best_iteration": 3,
        },
        checkpoint_path,
    )

    metadata = export_checkpoint(
        str(checkpoint_path),
        str(onnx_path),
        str(meta_path),
        simulations=8,
        c_puct=2.0,
    )
    assert onnx_path.exists() and meta_path.exists()
    assert metadata["format"] == "selfishgenes-model-v1"
    assert metadata["modelConfig"] == config.to_dict()
    assert metadata["search"]["simulations"] == 8
    assert metadata["trainingIteration"] == 3
    assert metadata["verification"]["maxLogitError"] < 1e-4

    session = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
    assert [item.name for item in session.get_inputs()] == ["input"]
    assert set(item.name for item in session.get_outputs()) == {"policy_logits", "value"}
    x = torch.from_numpy(encode_state(initial_state())).unsqueeze(0)
    with torch.inference_mode():
        ref_logits, ref_value = model(x)
    logits, value = session.run(None, {"input": x.numpy()})
    assert logits.shape == (1, ACTION_COUNT)
    assert np.allclose(logits, ref_logits.detach().numpy(), atol=1e-4)
    assert abs(float(np.asarray(value).reshape(-1)[0]) - float(ref_value[0])) < 1e-5
