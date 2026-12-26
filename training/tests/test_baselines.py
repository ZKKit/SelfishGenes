from __future__ import annotations

import json
from pathlib import Path

import pytest

from training.selfishgenes.baselines import (
    ORACLE_BEAM_WIDTH,
    ORACLE_BRANCH_WIDTH,
    ORACLE_DEPTH,
    SAGE_DEPTH,
    evaluate_settled_board,
    get_baseline,
    oracle_agent,
    sage_agent,
)
from training.selfishgenes.rules import (
    FINISHED,
    PLAYING,
    GameState,
    action_to_move,
    decode_board,
)

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures" / "baseline_parity.json").read_text(
        encoding="utf-8"
    )
)
MASK32 = 0xFFFF_FFFF


class Mulberry32:
    """Python mirror of src/ai/rng.ts, used only for TS/Python parity tests."""

    def __init__(self, seed: int) -> None:
        self.state = seed & MASK32

    def random(self) -> float:
        self.state = (self.state + 0x6D2B79F5) & MASK32
        value = self.state
        value = ((value ^ (value >> 15)) * (value | 1)) & MASK32
        inner = ((value ^ (value >> 7)) * (value | 61)) & MASK32
        value = (value ^ ((value + inner) & MASK32)) & MASK32
        return ((value ^ (value >> 14)) & MASK32) / 0x1_0000_0000


def _state_from_snapshot(snapshot: dict) -> GameState:
    finished = snapshot["status"] == "finished"
    winner = {"A": 1, "B": 2, "draw": 0}.get(snapshot["winner"], 0) if finished else 0
    reason = (
        {"extinction": 1, "no-legal-move": 2, "round-limit": 3}.get(snapshot["reason"], 0)
        if finished
        else 0
    )
    return GameState(
        board=decode_board(snapshot["board"]),
        turn=0 if snapshot["turn"] == "A" else 1,
        round=int(snapshot["round"]),
        status=FINISHED if finished else PLAYING,
        winner=winner,
        reason=reason,
    )


def test_python_rng_matches_the_typescript_mulberry32_outputs():
    for check in FIXTURE["rngChecks"]:
        rng = Mulberry32(check["seed"])
        outputs = [rng.random() for _ in check["outputs"]]
        assert outputs == pytest.approx(check["outputs"], abs=1e-15)


def test_static_evaluation_matches_the_typescript_evaluator_exactly():
    for case in FIXTURE["evaluations"]:
        board = decode_board(case["board"])
        assert evaluate_settled_board(board, 0) == pytest.approx(case["forA"], abs=1e-9)
        assert evaluate_settled_board(board, 1) == pytest.approx(case["forB"], abs=1e-9)
        assert evaluate_settled_board(board, 0) == -evaluate_settled_board(board, 1)


@pytest.mark.parametrize("case_index", range(len(FIXTURE["moves"])))
def test_sage_and_oracle_match_typescript_move_choices_for_shared_rng_seeds(case_index):
    case = FIXTURE["moves"][case_index]
    state = _state_from_snapshot(case["state"])
    agent = {"sage": sage_agent, "oracle": oracle_agent}[case["agent"]]
    action = agent(state, Mulberry32(case["seed"]))
    assert action_to_move(int(action)) == (case["move"]["from"], case["move"]["to"])


def test_oracle_and_sage_baselines_are_registered():
    assert get_baseline("oracle") is oracle_agent
    assert get_baseline("sage") is sage_agent
    assert SAGE_DEPTH == 2
    assert ORACLE_DEPTH == 4
    assert ORACLE_BEAM_WIDTH > 1
    assert ORACLE_BRANCH_WIDTH > 1
