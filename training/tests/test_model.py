from __future__ import annotations

import numpy as np
import torch

from training.selfishgenes.model import (
    ModelConfig,
    PolicyValueNet,
    TorchEvaluator,
    build_model,
)
from training.selfishgenes.rules import ACTION_COUNT, BOARD_SIZE, encode_state, initial_state


def tiny_config() -> ModelConfig:
    return ModelConfig(channels=16, blocks=1, groups=4, value_hidden=16)


def test_network_shapes_value_range_and_parameter_count():
    torch.manual_seed(0)
    config = tiny_config()
    model = build_model(config)
    assert isinstance(model, PolicyValueNet)
    assert model.parameter_count() > 0
    x = torch.randn(3, 4, BOARD_SIZE, BOARD_SIZE)
    logits, value = model(x)
    assert logits.shape == (3, ACTION_COUNT)
    assert value.shape == (3,)
    assert torch.isfinite(logits).all()
    assert float(value.detach().abs().max()) <= 1.0


def test_evaluator_masks_illegal_actions_and_is_deterministic():
    torch.manual_seed(1)
    model = build_model(tiny_config()).eval()
    evaluator = TorchEvaluator(model)
    state = initial_state()
    value, actions, priors = evaluator(state)
    assert actions.tolist() == state.legal_actions().tolist()
    assert len(actions) == len(priors) == 78
    assert priors.dtype == np.float32
    assert abs(float(priors.sum()) - 1.0) < 1e-5
    assert np.all(priors >= 0)
    assert -1.0 <= value <= 1.0

    value2, actions2, priors2 = evaluator(state)
    assert value2 == value
    assert actions2.tolist() == actions.tolist()
    assert np.array_equal(priors, priors2)


def test_policy_and_value_losses_can_be_optimised_on_a_tiny_batch():
    torch.manual_seed(2)
    model = build_model(tiny_config())
    state = initial_state()
    action_a = int(state.legal_actions()[0])
    child = state.apply_action(action_a)
    action_b = int(child.legal_actions()[0])

    inputs = torch.from_numpy(
        np.stack([encode_state(state), encode_state(child)], axis=0)
    )
    target_policy = torch.zeros(2, ACTION_COUNT)
    target_policy[0, action_a] = 1.0
    target_policy[1, action_b] = 1.0
    target_value = torch.tensor([1.0, -1.0])

    optimizer = torch.optim.Adam(model.parameters(), lr=0.01)
    initial_loss = None
    final_loss = None
    for _ in range(40):
        logits, value = model(inputs)
        log_probs = torch.log_softmax(logits, dim=-1)
        loss = (
            -(target_policy * log_probs).sum(dim=-1).mean()
            + torch.nn.functional.mse_loss(value, target_value)
        )
        initial_loss = float(loss.detach()) if initial_loss is None else initial_loss
        final_loss = float(loss.detach())
        optimizer.zero_grad(set_to_none=True)
        loss.backward()
        optimizer.step()

    assert initial_loss is not None and final_loss is not None
    assert final_loss < initial_loss * 0.5


def test_model_config_roundtrips_through_a_dict():
    config = ModelConfig(channels=24, blocks=2, groups=6, value_hidden=32)
    assert ModelConfig.from_mapping(config.to_dict()) == config
    assert build_model(config.to_dict()).config == config
