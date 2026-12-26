import {
  countBoard,
  createInitialBoard,
  evolveBoard,
  findLegalMoves,
  hasLegalMove,
  isAdjacent,
  squareName,
} from "./board";
import {
  CELL_COUNT,
  EMPTY,
  MAX_ROUNDS,
  PLAYER_COLOR,
  WHITE,
  type Board,
  type CellValue,
  type GameResult,
  type GameState,
  type Move,
  type Player,
} from "./types";

export function createInitialState(): GameState {
  return {
    board: createInitialBoard(),
    turn: "A",
    round: 0,
    status: "playing",
    result: null,
    lastMove: null,
  };
}

export function getLegalMoves(state: GameState): Move[] {
  if (state.status !== "playing") return [];
  return findLegalMoves(state.board, state.turn);
}

export function isLegalMove(state: GameState, move: Move): boolean {
  if (state.status !== "playing") return false;
  const { from, to } = move;
  if (
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    from < 0 ||
    from >= CELL_COUNT ||
    to < 0 ||
    to >= CELL_COUNT
  ) {
    return false;
  }
  return (
    state.board[from] === PLAYER_COLOR[state.turn] &&
    state.board[to] === EMPTY &&
    isAdjacent(from, to)
  );
}

function finished(state: GameState, result: GameResult): GameState {
  return { ...state, status: "finished", result };
}

/**
 * Resolve everything that follows a Life update.
 *
 * Order, as confirmed for this implementation:
 *  1. Extinction: neither player's cells left -> draw; one player gone -> other wins.
 *  2. No legal move: if the next player (A) cannot move, A loses immediately.
 *  3. Round limit: after round 511, if the match is still alive it is a draw.
 *
 * The no-move test is deliberately made only for the player whose turn is next.
 * If both players have no move, the next player loses.
 */
export function resolveAfterLife(
  board: Board,
  round: number,
  lastMove: Move | null = null,
): GameState {
  const state: GameState = {
    board,
    turn: "A",
    round,
    status: "playing",
    result: null,
    lastMove,
  };

  const counts = countBoard(board);
  if (counts.black === 0 && counts.white === 0) {
    return finished(state, { winner: "draw", reason: "extinction" });
  }
  if (counts.black === 0) {
    return finished(state, { winner: "B", reason: "extinction" });
  }
  if (counts.white === 0) {
    return finished(state, { winner: "A", reason: "extinction" });
  }
  if (!hasLegalMove(board, "A")) {
    return finished(state, { winner: "B", reason: "no-legal-move" });
  }
  if (round >= MAX_ROUNDS) {
    return finished(state, { winner: "draw", reason: "round-limit" });
  }
  return state;
}

/**
 * Apply exactly one legal move.
 *
 * A moves -> B's turn begins (B immediately loses if B has no legal move).
 * B moves -> one simultaneous Life update happens, the round counter increments,
 *           and post-Life win conditions are resolved.
 *
 * The input state is never mutated.
 */
export function applyMove(state: GameState, move: Move): GameState {
  if (state.status !== "playing") {
    throw new Error("Cannot move: the match is already finished.");
  }
  if (!isLegalMove(state, move)) {
    throw new Error(
      `Illegal move ${squareName(move.from)} -> ${squareName(move.to)} for ${state.turn}.`,
    );
  }

  if (state.turn === "A") {
    const board = state.board.slice() as CellValue[];
    board[move.from] = EMPTY;
    board[move.to] = PLAYER_COLOR[state.turn];
    const lastMove: Move = { from: move.from, to: move.to };
    const afterMove: GameState = {
      ...state,
      board,
      turn: "B",
      lastMove,
    };
    if (!hasLegalMove(board, "B")) {
      return finished(afterMove, { winner: "A", reason: "no-legal-move" });
    }
    return afterMove;
  }

  // B has moved: the UI can pause before this Life update while both players
  // acknowledge. The automatic engine path still resolves it immediately.
  return completeLifeUpdate(applyMoveBeforeLife(state, move));
}

/**
 * Apply White's move without running Life. The result is the visible
 * "before Life" position: the completed-round counter is unchanged, the next
 * actor will be A once Life resolves, and no terminal check has run yet.
 */
export function applyMoveBeforeLife(state: GameState, move: Move): GameState {
  if (state.status !== "playing") {
    throw new Error("Cannot move: the match is already finished.");
  }
  if (state.turn !== "B") {
    throw new Error("Only White's move can await the Life update.");
  }
  if (!isLegalMove(state, move)) {
    throw new Error(
      `Illegal move ${squareName(move.from)} -> ${squareName(move.to)} for ${state.turn}.`,
    );
  }

  const board = state.board.slice() as CellValue[];
  board[move.from] = EMPTY;
  board[move.to] = WHITE;
  return {
    ...state,
    board,
    turn: "A",
    lastMove: { from: move.from, to: move.to },
    status: "playing",
    result: null,
  };
}

/** Complete the Life update from the pre-Life state produced by B's move. */
export function completeLifeUpdate(state: GameState): GameState {
  if (state.status !== "playing" || state.lastMove === null) {
    throw new Error("Expected a position awaiting the Life update.");
  }
  return resolveAfterLife(evolveBoard(state.board), state.round + 1, state.lastMove);
}

/** Player whose turn it is next; remains meaningful after the match ends. */
export function nextTurn(state: GameState): Player {
  return state.turn;
}

/** True when the player to move has at least one legal move available. */
export function currentPlayerCanMove(state: GameState): boolean {
  if (state.status !== "playing") return false;
  return hasLegalMove(state.board, state.turn);
}

export { findLegalMoves };
export { MAX_ROUNDS };
