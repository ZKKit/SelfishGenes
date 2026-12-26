export const BOARD_SIZE = 15;
export const CELL_COUNT = BOARD_SIZE * BOARD_SIZE;
export const MAX_ROUNDS = 511;

/** Cell encodings used by the board vector. */
export const EMPTY = 0 as const;
export const BLACK = 1 as const;
export const WHITE = 2 as const;
export const CANCER = 3 as const;

export type CellValue = 0 | 1 | 2 | 3;
export type Player = "A" | "B";
export type Winner = Player | "draw";
export type GameStatus = "playing" | "finished";
export type ResultReason = "extinction" | "no-legal-move" | "round-limit";

/**
 * A board is a row-major, immutable 15×15 vector:
 * index = row * 15 + column, with row 0 at the top.
 */
export type Board = readonly CellValue[];

export interface Move {
  /** Row-major index of the moving cell. */
  readonly from: number;
  /** Row-major index of the destination square. */
  readonly to: number;
}

export interface GameResult {
  readonly winner: Winner;
  readonly reason: ResultReason;
}

export interface GameState {
  readonly board: Board;
  /** The player who moves next (or would have moved next, once finished). */
  readonly turn: Player;
  /** Number of fully completed rounds (A move, B move, Life update). */
  readonly round: number;
  readonly status: GameStatus;
  readonly result: GameResult | null;
  readonly lastMove: Move | null;
}

export const PLAYER_COLOR: Record<Player, 1 | 2> = {
  A: BLACK,
  B: WHITE,
};

export function otherPlayer(player: Player): Player {
  return player === "A" ? "B" : "A";
}

export function playerOfColor(value: CellValue): Player | null {
  if (value === BLACK) return "A";
  if (value === WHITE) return "B";
  return null;
}
