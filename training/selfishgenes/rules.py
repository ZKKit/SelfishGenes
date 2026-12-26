"""Fast Python implementation of the SelfishGenes rules for training.

This mirrors ``src/engine`` (v0.1 rules) and uses the same logical coordinates:
row-major 15 x 15, Black = 1 / A, White = 2 / B, cancer = 3. The engine is
vectorised with NumPy so MCTS can create many states cheaply.
"""

from __future__ import annotations

from typing import Final

import numpy as np

BOARD_SIZE: Final = 15
CELL_COUNT: Final = BOARD_SIZE * BOARD_SIZE
MAX_ROUNDS: Final = 511

EMPTY: Final = 0
BLACK: Final = 1
WHITE: Final = 2
CANCER: Final = 3

PLAYING: Final = 0
FINISHED: Final = 1

WIN_DRAW: Final = 0
WIN_A: Final = 1
WIN_B: Final = 2

REASON_NONE: Final = 0
REASON_EXTINCTION: Final = 1
REASON_NO_LEGAL_MOVE: Final = 2
REASON_ROUND_LIMIT: Final = 3

# Row/column offsets for the 8 directions. Action index = square * 8 + direction.
DIRECTIONS: Final = (
    (-1, -1),  # 0 NW
    (-1, 0),   # 1 N
    (-1, 1),   # 2 NE
    (0, -1),   # 3 W
    (0, 1),    # 4 E
    (1, -1),   # 5 SW
    (1, 0),    # 6 S
    (1, 1),    # 7 SE
)
ACTION_COUNT: Final = CELL_COUNT * 8

ACTION_FROM = np.repeat(np.arange(CELL_COUNT, dtype=np.int16), 8)
ACTION_DIR = np.tile(np.arange(8, dtype=np.int16), CELL_COUNT)
ACTION_TO = np.full(ACTION_COUNT, -1, dtype=np.int16)
for _action in range(ACTION_COUNT):
    _row, _col = divmod(int(ACTION_FROM[_action]), BOARD_SIZE)
    _dr, _dc = DIRECTIONS[int(ACTION_DIR[_action])]
    _rr, _cc = _row + _dr, _col + _dc
    if 0 <= _rr < BOARD_SIZE and 0 <= _cc < BOARD_SIZE:
        ACTION_TO[_action] = _rr * BOARD_SIZE + _cc
ACTION_IN_BOUNDS = ACTION_TO >= 0
ACTION_TO_SAFE = np.where(ACTION_IN_BOUNDS, ACTION_TO, 0).astype(np.int16)
EMPTY_ACTIONS = np.empty(0, dtype=np.int32)

WINNER_TEXT = {WIN_DRAW: "draw", WIN_A: "A", WIN_B: "B"}
REASON_TEXT = {
    REASON_NONE: None,
    REASON_EXTINCTION: "extinction",
    REASON_NO_LEGAL_MOVE: "no-legal-move",
    REASON_ROUND_LIMIT: "round-limit",
}
STATUS_TEXT = {PLAYING: "playing", FINISHED: "finished"}


def initial_board() -> np.ndarray:
    """A16 plus-shapes and B20 X-shapes in four 3-column blocks (D,H,L empty)."""
    board = np.zeros((BOARD_SIZE, BOARD_SIZE), dtype=np.uint8)
    for start in (0, 4, 8, 12):
        board[1, start] = BLACK
        board[0, start + 1] = BLACK
        board[2, start + 1] = BLACK
        board[1, start + 2] = BLACK

        board[12, start] = WHITE
        board[14, start] = WHITE
        board[13, start + 1] = WHITE
        board[12, start + 2] = WHITE
        board[14, start + 2] = WHITE
    return board.reshape(CELL_COUNT).copy()


def legal_mask(board: np.ndarray, turn: int) -> np.ndarray:
    """Boolean mask over all 1800 actions for the given turn (0 = A, 1 = B)."""
    own = BLACK if turn == 0 else WHITE
    flat = np.asarray(board, dtype=np.uint8).reshape(CELL_COUNT)
    return (
        ACTION_IN_BOUNDS
        & (flat[ACTION_FROM] == own)
        & (flat[ACTION_TO_SAFE] == EMPTY)
    )


def has_legal_action(board: np.ndarray, turn: int) -> bool:
    return bool(legal_mask(board, turn).any())


def evolve_board(board: np.ndarray) -> np.ndarray:
    """One simultaneous Conway Life update with SelfishGenes birth colours."""
    current = np.asarray(board, dtype=np.uint8).reshape(BOARD_SIZE, BOARD_SIZE)
    padded = np.zeros((BOARD_SIZE + 2, BOARD_SIZE + 2), dtype=np.uint8)
    padded[1:-1, 1:-1] = current

    live = np.zeros((BOARD_SIZE, BOARD_SIZE), dtype=np.uint8)
    black = np.zeros((BOARD_SIZE, BOARD_SIZE), dtype=np.uint8)
    white = np.zeros((BOARD_SIZE, BOARD_SIZE), dtype=np.uint8)
    for dr in range(3):
        for dc in range(3):
            if dr == 1 and dc == 1:
                continue
            segment = padded[dr : dr + BOARD_SIZE, dc : dc + BOARD_SIZE]
            live += segment != EMPTY
            black += segment == BLACK
            white += segment == WHITE

    nxt = np.zeros((BOARD_SIZE, BOARD_SIZE), dtype=np.uint8)
    survives = (current != EMPTY) & ((live == 2) | (live == 3))
    nxt[survives] = current[survives]
    born = (current == EMPTY) & (live == 3)
    nxt[born & (black == 3)] = BLACK
    nxt[born & (white == 3)] = WHITE
    nxt[born & (black != 3) & (white != 3)] = CANCER
    return nxt.reshape(CELL_COUNT).copy()


class GameState:
    """An immutable-by-convention position + result. Treat fields as read-only."""

    __slots__ = ("board", "turn", "round", "status", "winner", "reason", "_legal")

    def __init__(
        self,
        board: np.ndarray,
        turn: int = 0,
        round: int = 0,
        status: int = PLAYING,
        winner: int = WIN_DRAW,
        reason: int = REASON_NONE,
    ) -> None:
        self.board = np.ascontiguousarray(board, dtype=np.uint8).reshape(CELL_COUNT)
        self.turn = int(turn)
        self.round = int(round)
        self.status = int(status)
        self.winner = int(winner)
        self.reason = int(reason)
        self._legal: np.ndarray | None = None

    @property
    def is_finished(self) -> bool:
        return self.status == FINISHED

    def legal_actions(self) -> np.ndarray:
        if self._legal is None:
            if self.status != PLAYING:
                self._legal = EMPTY_ACTIONS
            else:
                self._legal = np.flatnonzero(legal_mask(self.board, self.turn)).astype(
                    np.int32
                )
        return self._legal

    def _finish(self, winner: int, reason: int) -> None:
        self.status = FINISHED
        self.winner = winner
        self.reason = reason
        self._legal = EMPTY_ACTIONS

    def value_for_current_player(self) -> float:
        """Terminal value from the perspective of the player whose turn it is."""
        if self.status != FINISHED:
            raise ValueError("value_for_current_player requires a finished state.")
        if self.winner == WIN_DRAW:
            return 0.0
        return 1.0 if self.winner == self.turn + 1 else -1.0

    def apply_action(self, action: int, *, validate: bool = False) -> GameState:
        """Apply one action (index = from_square * 8 + direction)."""
        if self.status != PLAYING:
            raise ValueError("Cannot move in a finished game.")
        action = int(action)
        if validate and not bool(legal_mask(self.board, self.turn)[action]):
            raise ValueError(f"Illegal action {action} in the current position.")

        from_square = int(ACTION_FROM[action])
        to_square = int(ACTION_TO[action])
        color = BLACK if self.turn == 0 else WHITE
        board = self.board.copy()
        board[from_square] = EMPTY
        board[to_square] = color

        if self.turn == 0:
            child = GameState(board=board, turn=1, round=self.round)
            if not has_legal_action(board, 1):
                child._finish(WIN_A, REASON_NO_LEGAL_MOVE)
            return child

        return resolve_after_life(evolve_board(board), self.round + 1)


def initial_state() -> GameState:
    return GameState(board=initial_board(), turn=0, round=0)


def resolve_after_life(board: np.ndarray, completed_rounds: int) -> GameState:
    """Resolve extinction, next-player no-move, then the 511-round draw."""
    flat = np.asarray(board, dtype=np.uint8).reshape(CELL_COUNT)
    state = GameState(board=flat, turn=0, round=completed_rounds)
    black_count = int(np.count_nonzero(flat == BLACK))
    white_count = int(np.count_nonzero(flat == WHITE))

    if black_count == 0 and white_count == 0:
        state._finish(WIN_DRAW, REASON_EXTINCTION)
    elif black_count == 0:
        state._finish(WIN_B, REASON_EXTINCTION)
    elif white_count == 0:
        state._finish(WIN_A, REASON_EXTINCTION)
    elif not has_legal_action(flat, 0):
        state._finish(WIN_B, REASON_NO_LEGAL_MOVE)
    elif completed_rounds >= MAX_ROUNDS:
        state._finish(WIN_DRAW, REASON_ROUND_LIMIT)
    return state


def encode_board(board: np.ndarray) -> str:
    return "".join("0123"[int(value)] for value in np.asarray(board).reshape(CELL_COUNT))


def decode_board(encoded: str) -> np.ndarray:
    if len(encoded) != CELL_COUNT or any(ch not in "0123" for ch in encoded):
        raise ValueError(
            f"A board encoding must be exactly {CELL_COUNT} digits from 0 to 3."
        )
    return np.fromiter((int(ch) for ch in encoded), dtype=np.uint8, count=CELL_COUNT)


def encode_state(state: GameState) -> np.ndarray:
    """Canonical model input, always from the side-to-move's perspective.

    Channels: 0 own cells, 1 opponent cells, 2 cancer cells, 3 completed
    rounds / 511 (a constant plane).
    """
    board = state.board.reshape(BOARD_SIZE, BOARD_SIZE)
    own = BLACK if state.turn == 0 else WHITE
    opponent = WHITE if state.turn == 0 else BLACK
    planes = np.zeros((4, BOARD_SIZE, BOARD_SIZE), dtype=np.float32)
    planes[0] = board == own
    planes[1] = board == opponent
    planes[2] = board == CANCER
    planes[3] = state.round / MAX_ROUNDS
    return planes


def action_to_move(action: int) -> tuple[int, int]:
    return int(ACTION_FROM[action]), int(ACTION_TO[action])


def action_from_move(from_square: int, to_square: int) -> int:
    from_row, from_col = divmod(int(from_square), BOARD_SIZE)
    if not (0 <= from_square < CELL_COUNT and 0 <= to_square < CELL_COUNT):
        raise ValueError("Squares must be in the range 0..168.")
    for direction, (dr, dc) in enumerate(DIRECTIONS):
        row = from_row + dr
        col = from_col + dc
        if (
            0 <= row < BOARD_SIZE
            and 0 <= col < BOARD_SIZE
            and row * BOARD_SIZE + col == to_square
        ):
            return from_square * 8 + direction
    raise ValueError(f"Squares {from_square} and {to_square} are not Moore neighbours.")


def counts(state: GameState) -> tuple[int, int, int]:
    board = state.board
    return (
        int(np.count_nonzero(board == BLACK)),
        int(np.count_nonzero(board == WHITE)),
        int(np.count_nonzero(board == CANCER)),
    )
