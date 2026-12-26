"""Policy/value residual convolutional network used by MCTS self-play."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any, Mapping

import numpy as np
import torch
import torch.nn.functional as F
from torch import nn

from .rules import ACTION_COUNT, BOARD_SIZE, GameState, encode_state


@dataclass(frozen=True)
class ModelConfig:
    input_channels: int = 4
    channels: int = 64
    blocks: int = 4
    groups: int = 8
    value_hidden: int = 64
    policy_channels: int = 8

    def to_dict(self) -> dict[str, int]:
        return asdict(self)

    @classmethod
    def from_mapping(cls, raw: Mapping[str, Any]) -> "ModelConfig":
        return cls(
            input_channels=int(raw.get("input_channels", 4)),
            channels=int(raw.get("channels", 64)),
            blocks=int(raw.get("blocks", 4)),
            groups=int(raw.get("groups", 8)),
            value_hidden=int(raw.get("value_hidden", 64)),
            policy_channels=int(raw.get("policy_channels", 8)),
        )

    def validate(self) -> None:
        if self.input_channels != 4:
            raise ValueError("The network input must have 4 channels.")
        if self.channels <= 0 or self.channels % self.groups != 0:
            raise ValueError("channels must be positive and divisible by groups.")
        if self.blocks < 0:
            raise ValueError("blocks must be non-negative.")
        if self.policy_channels != 8:
            raise ValueError("policy_channels must be 8 (one logit per Moore direction).")


class ResidualBlock(nn.Module):
    def __init__(self, channels: int, groups: int) -> None:
        super().__init__()
        self.conv1 = nn.Conv2d(channels, channels, 3, padding=1, bias=False)
        self.norm1 = nn.GroupNorm(groups, channels)
        self.conv2 = nn.Conv2d(channels, channels, 3, padding=1, bias=False)
        self.norm2 = nn.GroupNorm(groups, channels)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        h = F.relu(self.norm1(self.conv1(x)))
        h = self.norm2(self.conv2(h))
        return F.relu(h + x)


class PolicyValueNet(nn.Module):
    """Input [N, 4, 15, 15] -> policy logits [N, 1800], value [N] in (-1, 1).

    Policy logits are laid out as ``from_square * 8 + direction`` where the
    direction order is ``rules.DIRECTIONS``. The value is always from the
    perspective of the side to move (the input itself is canonicalised).
    """

    def __init__(self, config: ModelConfig) -> None:
        super().__init__()
        config.validate()
        self.config = config
        c = config.channels

        self.stem = nn.Conv2d(config.input_channels, c, 3, padding=1, bias=False)
        self.stem_norm = nn.GroupNorm(config.groups, c)
        self.blocks = nn.ModuleList(
            [ResidualBlock(c, config.groups) for _ in range(config.blocks)]
        )

        self.policy_conv = nn.Conv2d(c, config.policy_channels, 1)
        self.value_conv = nn.Conv2d(c, 8, 1)
        self.value_fc1 = nn.Linear(8 * BOARD_SIZE * BOARD_SIZE, config.value_hidden)
        self.value_fc2 = nn.Linear(config.value_hidden, 1)

        self._init_weights()

    def _init_weights(self) -> None:
        for module in self.modules():
            if isinstance(module, nn.Conv2d):
                if module is self.policy_conv or module is self.value_conv:
                    continue
                nn.init.kaiming_normal_(module.weight, mode="fan_out", nonlinearity="relu")
                if module.bias is not None:
                    nn.init.zeros_(module.bias)
            elif isinstance(module, nn.GroupNorm):
                nn.init.ones_(module.weight)
                nn.init.zeros_(module.bias)
            elif isinstance(module, nn.Linear):
                nn.init.xavier_uniform_(module.weight)
                nn.init.zeros_(module.bias)
        # Start with near-uniform priors and a value near zero, as AlphaZero does.
        nn.init.normal_(self.policy_conv.weight, mean=0.0, std=0.01)
        nn.init.zeros_(self.policy_conv.bias)
        nn.init.normal_(self.value_conv.weight, mean=0.0, std=0.01)
        nn.init.zeros_(self.value_conv.bias)
        nn.init.normal_(self.value_fc2.weight, mean=0.0, std=0.01)
        nn.init.zeros_(self.value_fc2.bias)

    def forward(self, x: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor]:
        h = F.relu(self.stem_norm(self.stem(x)))
        for block in self.blocks:
            h = block(h)

        policy_map = self.policy_conv(h)  # [N, 8, 15, 15]
        batch = policy_map.shape[0]
        policy_logits = policy_map.permute(0, 2, 3, 1).reshape(batch, ACTION_COUNT)

        value = F.relu(self.value_conv(h)).reshape(batch, -1)
        value = F.relu(self.value_fc1(value))
        value = torch.tanh(self.value_fc2(value)).squeeze(-1)
        return policy_logits, value

    def parameter_count(self) -> int:
        return sum(parameter.numel() for parameter in self.parameters())


def build_model(config: ModelConfig | Mapping[str, Any]) -> PolicyValueNet:
    if not isinstance(config, ModelConfig):
        config = ModelConfig.from_mapping(config)
    return PolicyValueNet(config)


class TorchEvaluator:
    """Wrap a PolicyValueNet as an MCTS evaluator for one position at a time."""

    def __init__(self, model: PolicyValueNet) -> None:
        self.model = model.eval()

    def __call__(self, state: GameState) -> tuple[float, np.ndarray, np.ndarray]:
        actions = state.legal_actions()
        if len(actions) == 0:
            raise ValueError("Cannot evaluate a non-terminal state without legal actions.")
        x = torch.from_numpy(encode_state(state)).unsqueeze(0)
        with torch.inference_mode():
            logits_tensor, value_tensor = self.model(x)
        logits = logits_tensor[0].detach().cpu().numpy().astype(np.float64)
        legal_logits = logits[actions]
        legal_logits = legal_logits - np.max(legal_logits)
        probs = np.exp(legal_logits)
        probs = probs / probs.sum()
        return float(value_tensor[0].item()), actions, probs.astype(np.float32)
