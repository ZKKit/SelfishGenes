import {
  BLACK,
  BOARD_SIZE,
  CANCER,
  CELL_COUNT,
  EMPTY,
  MAX_ROUNDS,
  PLAYER_COLOR,
  WHITE,
  type Board,
  type CellValue,
  type Move,
  type Player,
} from "./types";

const FILES = Array.from(
  { length: BOARD_SIZE },
  (_, column) => String.fromCharCode(65 + column),
).join("");

function buildNeighbors(): readonly (readonly number[])[] {
  const table: number[][] = [];
  for (let index = 0; index < CELL_COUNT; index += 1) {
    const row = Math.floor(index / BOARD_SIZE);
    const col = index % BOARD_SIZE;
    const neighbors: number[] = [];
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        if (dr === 0 && dc === 0) continue;
        const nextRow = row + dr;
        const nextCol = col + dc;
        if (
          nextRow >= 0 &&
          nextRow < BOARD_SIZE &&
          nextCol >= 0 &&
          nextCol < BOARD_SIZE
        ) {
          neighbors.push(nextRow * BOARD_SIZE + nextCol);
        }
      }
    }
    // Row-major order makes move generation canonical and deterministic.
    neighbors.sort((a, b) => a - b);
    table.push(neighbors);
  }
  return table;
}

/**
 * In-bounds Moore neighbours for every square, precomputed in row-major order.
 * Off-board positions are simply absent, so Life never wraps around the edge.
 */
export const NEIGHBORS: readonly (readonly number[])[] = buildNeighbors();

export function rowOf(index: number): number {
  return Math.floor(index / BOARD_SIZE);
}

export function colOf(index: number): number {
  return index % BOARD_SIZE;
}

export function indexOf(row: number, col: number): number {
  return row * BOARD_SIZE + col;
}

export function squareName(index: number): string {
  const row = rowOf(index) + 1;
  const file = FILES[colOf(index)] ?? "?";
  return `${file}${row}`;
}

export function isAdjacent(from: number, to: number): boolean {
  return NEIGHBORS[from]?.includes(to) ?? false;
}

/**
 * Initial position repeats a three-column block at A–C, E–G, I–K and M–O,
 * leaving files D, H and L empty:
 * - A (16 cells): in rows 1–3 each block is a plus without its centre
 *   (left-middle, top-middle, bottom-middle, right-middle).
 * - B (20 cells): in rows 13–15 each block is an X
 *   (four corners plus the centre).
 * No Life update is performed here.
 */
export function createInitialBoard(): CellValue[] {
  const board = new Array<CellValue>(CELL_COUNT).fill(EMPTY);
  for (const start of [0, 4, 8, 12]) {
    board[indexOf(1, start)] = BLACK;
    board[indexOf(0, start + 1)] = BLACK;
    board[indexOf(2, start + 1)] = BLACK;
    board[indexOf(1, start + 2)] = BLACK;

    board[indexOf(12, start)] = WHITE;
    board[indexOf(14, start)] = WHITE;
    board[indexOf(13, start + 1)] = WHITE;
    board[indexOf(12, start + 2)] = WHITE;
    board[indexOf(14, start + 2)] = WHITE;
  }
  return board;
}

export interface BoardCounts {
  readonly black: number;
  readonly white: number;
  readonly cancer: number;
}

export function countBoard(board: Board): BoardCounts {
  let black = 0;
  let white = 0;
  let cancer = 0;
  for (let index = 0; index < CELL_COUNT; index += 1) {
    const value = board[index];
    if (value === BLACK) black += 1;
    else if (value === WHITE) white += 1;
    else if (value === CANCER) cancer += 1;
  }
  return { black, white, cancer };
}

/**
 * One simultaneous Conway Life update (B3/S23) over the bounded 15×15 board.
 *
 * - Live cells survive with 2 or 3 live Moore neighbours and never change owner.
 * - Empty cells with exactly 3 live neighbours are born.
 * - A birth with three Black parents is Black; with three White parents is White.
 * - Every other birth (including three Cancer parents) is a Cancer cell.
 * - Neighbour counts include Black, White, and Cancer cells alike.
 */
export function evolveBoard(board: Board): CellValue[] {
  const next = new Array<CellValue>(CELL_COUNT).fill(EMPTY);

  for (let index = 0; index < CELL_COUNT; index += 1) {
    const neighbors = NEIGHBORS[index] ?? [];
    let live = 0;
    let parentMask = 0;
    for (let n = 0; n < neighbors.length; n += 1) {
      const value = board[neighbors[n] ?? 0] ?? EMPTY;
      if (value !== EMPTY) {
        live += 1;
        parentMask |= 1 << value;
      }
    }

    const current = board[index] ?? EMPTY;
    if (current !== EMPTY) {
      if (live === 2 || live === 3) next[index] = current;
    } else if (live === 3) {
      if (parentMask === 1 << BLACK) next[index] = BLACK;
      else if (parentMask === 1 << WHITE) next[index] = WHITE;
      else next[index] = CANCER;
    }
  }

  return next;
}

/**
 * All legal moves for one player, in canonical order:
 * source square ascending, then in-bounds Moore destination ascending.
 */
export function findLegalMoves(board: Board, player: Player): Move[] {
  const color = PLAYER_COLOR[player];
  const moves: Move[] = [];
  for (let from = 0; from < CELL_COUNT; from += 1) {
    if (board[from] !== color) continue;
    for (const to of NEIGHBORS[from] ?? []) {
      if (board[to] === EMPTY) moves.push({ from, to });
    }
  }
  return moves;
}

export function hasLegalMove(board: Board, player: Player): boolean {
  const color = PLAYER_COLOR[player];
  for (let from = 0; from < CELL_COUNT; from += 1) {
    if (board[from] !== color) continue;
    for (const to of NEIGHBORS[from] ?? []) {
      if (board[to] === EMPTY) return true;
    }
  }
  return false;
}

export interface LifeDiff {
  readonly births: number;
  readonly deaths: number;
  readonly born: BoardCounts;
  readonly lost: BoardCounts;
}

/** Counts what changed between two consecutive boards. */
export function diffBoards(before: Board, after: Board): LifeDiff {
  const born = { black: 0, white: 0, cancer: 0 };
  const lost = { black: 0, white: 0, cancer: 0 };
  let births = 0;
  let deaths = 0;

  for (let index = 0; index < CELL_COUNT; index += 1) {
    const was = before[index] ?? EMPTY;
    const now = after[index] ?? EMPTY;
    if (was === now) continue;

    // A living cell changing owner is counted as both a death and a birth.
    if (was !== EMPTY) {
      deaths += 1;
      if (was === BLACK) lost.black += 1;
      else if (was === WHITE) lost.white += 1;
      else if (was === CANCER) lost.cancer += 1;
    }
    if (now !== EMPTY) {
      births += 1;
      if (now === BLACK) born.black += 1;
      else if (now === WHITE) born.white += 1;
      else if (now === CANCER) born.cancer += 1;
    }
  }

  return { births, deaths, born, lost };
}

/** A compact debugging / record representation, one row per line. */
export function boardToAscii(board: Board): string {
  const symbols = [".", "A", "B", "C"] as const;
  const rows: string[] = [];
  for (let row = 0; row < BOARD_SIZE; row += 1) {
    let line = "";
    for (let col = 0; col < BOARD_SIZE; col += 1) {
      line += symbols[board[indexOf(row, col)] ?? EMPTY];
    }
    rows.push(line);
  }
  return rows.join("\n");
}

/** Stable 225-character representation intended for records and ML tooling. */
export function encodeBoard(board: Board): string {
  let encoded = "";
  for (let index = 0; index < CELL_COUNT; index += 1) {
    encoded += String(board[index] ?? EMPTY);
  }
  return encoded;
}

export function decodeBoard(encoded: string): CellValue[] {
  if (encoded.length !== CELL_COUNT || !/^[0-3]+$/.test(encoded)) {
    throw new Error(
      `Encoded board must contain exactly ${CELL_COUNT} digits from 0 to 3.`,
    );
  }
  return Array.from(encoded, (char) => Number(char) as CellValue);
}

export { MAX_ROUNDS };
