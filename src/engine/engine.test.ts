import { describe, expect, it } from "vitest";
import {
  BLACK,
  BOARD_SIZE,
  CANCER,
  CELL_COUNT,
  EMPTY,
  MAX_ROUNDS,
  WHITE,
  applyMove,
  boardToAscii,
  colOf,
  countBoard,
  createInitialBoard,
  createInitialState,
  decodeBoard,
  diffBoards,
  encodeBoard,
  evolveBoard,
  findLegalMoves,
  getLegalMoves,
  hasLegalMove,
  indexOf,
  isAdjacent,
  isLegalMove,
  resolveAfterLife,
  rowOf,
  squareName,
  type Board,
  type CellValue,
  type GameState,
  type Move,
  type Player,
} from "./index";

function emptyBoard(): CellValue[] {
  return new Array<CellValue>(CELL_COUNT).fill(EMPTY);
}

function put(
  board: CellValue[],
  cells: ReadonlyArray<readonly [row: number, col: number, value: CellValue]>,
): CellValue[] {
  for (const [row, col, value] of cells) board[indexOf(row, col)] = value;
  return board;
}

function putBlock(
  board: CellValue[],
  top: number,
  left: number,
  value: CellValue,
): CellValue[] {
  for (let dr = 0; dr < 2; dr += 1) {
    for (let dc = 0; dc < 2; dc += 1) {
      board[indexOf(top + dr, left + dc)] = value;
    }
  }
  return board;
}

function playingState(board: Board, turn: Player = "A", round = 0): GameState {
  return { board, turn, round, status: "playing", result: null, lastMove: null };
}

function denseBoard(): CellValue[] {
  const board = emptyBoard();
  for (let index = 0; index < CELL_COUNT; index += 1) {
    board[index] = rowOf(index) < 6 ? BLACK : WHITE;
  }
  return board;
}

/** Full board except A1, with A now able to move there and B sealed off. */
function sealedBoard(): CellValue[] {
  const board = emptyBoard();
  for (let index = 0; index < CELL_COUNT; index += 1) {
    board[index] = rowOf(index) < 11 ? BLACK : WHITE;
  }
  board[0] = EMPTY;
  return board;
}

function twoBlocks(): CellValue[] {
  const board = emptyBoard();
  putBlock(board, 0, 0, BLACK);
  putBlock(board, 10, 10, WHITE);
  return board;
}

function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

const A = BLACK;
const B = WHITE;
const C = CANCER;

function namedSquare(name: string): number {
  return indexOf(Number(name.slice(1)) - 1, name.charCodeAt(0) - 65);
}

describe("initial position", () => {
  it("lays out the 15×15 opening pattern and lets A move first", () => {
    const state = createInitialState();
    expect(state.turn).toBe("A");
    expect(state.round).toBe(0);
    expect(state.status).toBe("playing");
    expect(state.result).toBeNull();
    expect(state.lastMove).toBeNull();

    const black = new Set(
      ["A2", "B1", "B3", "C2", "E2", "F1", "F3", "G2", "I2", "J1", "J3", "K2", "M2", "N1", "N3", "O2"].map(
        namedSquare,
      ),
    );
    const white = new Set(
      [
        "A13", "A15", "B14", "C13", "C15",
        "E13", "E15", "F14", "G13", "G15",
        "I13", "I15", "J14", "K13", "K15",
        "M13", "M15", "N14", "O13", "O15",
      ].map(namedSquare),
    );
    for (let index = 0; index < CELL_COUNT; index += 1) {
      expect(state.board[index]).toBe(black.has(index) ? BLACK : white.has(index) ? WHITE : EMPTY);
    }
    expect(BOARD_SIZE).toBe(15);
    expect(CELL_COUNT).toBe(225);
    expect(black.size).toBe(16);
    expect(white.size).toBe(20);
    expect(countBoard(state.board)).toEqual({ black: 16, white: 20, cancer: 0 });
  });

  it("does not perform an initial Life update", () => {
    const state = createInitialState();
    expect(state.board).toEqual(createInitialBoard());
    expect(state.board).not.toEqual(evolveBoard(state.board));
    expect(countBoard(state.board).black).toBe(16);
    expect(countBoard(state.board).white).toBe(20);
  });

  it("offers 78 legal opening moves, all in-bounds Moore moves", () => {
    const state = createInitialState();
    const moves = getLegalMoves(state);
    expect(moves).toHaveLength(78);
    expect(moves[0]).toEqual({ from: indexOf(0, 1), to: indexOf(0, 0) });
    expect(moves.at(-1)).toEqual({ from: indexOf(2, 13), to: indexOf(3, 14) });
    for (const move of moves) {
      expect(state.board[move.from]).toBe(BLACK);
      expect(state.board[move.to]).toBe(EMPTY);
      expect(isAdjacent(move.from, move.to)).toBe(true);
    }
    expect(new Set(moves.map((move) => `${move.from}-${move.to}`)).size).toBe(78);
  });
});

describe("moving cells", () => {
  it("moves a cell to an empty Moore neighbour and does not evolve after A", () => {
    const state = createInitialState();
    const move: Move = { from: indexOf(0, 1), to: indexOf(0, 0) };
    const originalBoard = state.board.slice();
    const next = applyMove(state, move);

    expect(next.turn).toBe("B");
    expect(next.round).toBe(0);
    expect(next.status).toBe("playing");
    expect(next.lastMove).toEqual(move);
    expect(next.board[move.from]).toBe(EMPTY);
    expect(next.board[move.to]).toBe(BLACK);
    expect(countBoard(next.board).black).toBe(16);
    expect(state.board).toEqual(originalBoard);
    expect(next.board).not.toEqual(evolveBoard(originalBoard));
  });

  it("does not evolve after B until B has moved, then evolves exactly once", () => {
    const board = twoBlocks();
    const before = playingState(board, "B", 0);
    const move: Move = { from: indexOf(10, 10), to: indexOf(9, 9) };
    const afterMove = board.slice() as CellValue[];
    afterMove[move.from] = EMPTY;
    afterMove[move.to] = WHITE;

    const next = applyMove(before, move);
    expect(next.board).toEqual(evolveBoard(afterMove));
    expect(next.round).toBe(1);
    expect(next.turn).toBe("A");
    expect(next.status).toBe("playing");
    expect(countBoard(next.board)).toEqual({ black: 4, white: 3, cancer: 0 });
    expect(next.lastMove).toEqual(move);
  });

  it("allows all eight Moore directions and excludes the other squares", () => {
    const board = put(emptyBoard(), [[6, 6, BLACK]]);
    const state = playingState(board);
    const moves = getLegalMoves(state);
    expect(moves).toHaveLength(8);
    expect(new Set(moves.map((move) => move.to))).toEqual(
      new Set([
        indexOf(5, 5),
        indexOf(5, 6),
        indexOf(5, 7),
        indexOf(6, 5),
        indexOf(6, 7),
        indexOf(7, 5),
        indexOf(7, 6),
        indexOf(7, 7),
      ]),
    );
  });

  it("uses Moore adjacency at a corner and never allows leaving the board", () => {
    const state = playingState(put(emptyBoard(), [[0, 0, BLACK]]));
    const moves = getLegalMoves(state);
    expect(moves.map((move) => move.to).sort((a, b) => a - b)).toEqual([
      indexOf(0, 1),
      indexOf(1, 0),
      indexOf(1, 1),
    ]);
    for (const move of moves) {
      expect(rowOf(move.to)).toBeGreaterThanOrEqual(0);
      expect(rowOf(move.to)).toBeLessThan(BOARD_SIZE);
      expect(colOf(move.to)).toBeGreaterThanOrEqual(0);
      expect(colOf(move.to)).toBeLessThan(BOARD_SIZE);
    }
  });

  it("rejects moving the wrong colour, non-adjacent moves, occupied squares, and off-board squares", () => {
    const board = put(emptyBoard(), [
      [6, 6, BLACK],
      [6, 7, WHITE],
      [5, 5, CANCER],
    ]);
    const state = playingState(board);

    expect(isLegalMove(state, { from: indexOf(6, 7), to: indexOf(7, 8) })).toBe(false);
    expect(isLegalMove(state, { from: indexOf(6, 6), to: indexOf(6, 8) })).toBe(false);
    expect(isLegalMove(state, { from: indexOf(6, 6), to: indexOf(6, 7) })).toBe(false);
    expect(isLegalMove(state, { from: indexOf(6, 6), to: indexOf(5, 5) })).toBe(false);
    expect(isLegalMove(state, { from: indexOf(6, 6), to: -1 })).toBe(false);
    expect(isLegalMove(state, { from: indexOf(6, 6), to: CELL_COUNT })).toBe(false);
    expect(isLegalMove(state, { from: 6.5, to: indexOf(5, 6) })).toBe(false);

    expect(() => applyMove(state, { from: indexOf(6, 6), to: indexOf(6, 7) })).toThrow(
      /Illegal move/,
    );
    expect(state.board).toEqual(board);
  });

  it("never captures: only empty destinations appear in the legal moves", () => {
    const board = put(emptyBoard(), [
      [6, 6, BLACK],
      [5, 5, WHITE],
      [5, 6, BLACK],
      [5, 7, CANCER],
    ]);
    const moves = findLegalMoves(board, "A");
    expect(moves.some((move) => [indexOf(5, 5), indexOf(5, 6), indexOf(5, 7)].includes(move.to))).toBe(
      false,
    );
    expect(moves.filter((move) => move.from === indexOf(6, 6))).toHaveLength(5);
  });

  it("ends a match immediately when A's move leaves B with no legal move", () => {
    const board = sealedBoard();
    const state = playingState(board, "A", 0);
    expect(hasLegalMove(board, "A")).toBe(true);

    const next = applyMove(state, { from: indexOf(1, 1), to: indexOf(0, 0) });
    expect(next.status).toBe("finished");
    expect(next.result).toEqual({ winner: "A", reason: "no-legal-move" });
    expect(next.turn).toBe("B");
    expect(next.round).toBe(0);
    expect(next.board[indexOf(0, 0)]).toBe(BLACK);
    expect(next.board[indexOf(1, 1)]).toBe(EMPTY);
    expect(getLegalMoves(next)).toEqual([]);
  });

  it("does not mutate state and rejects moves after the match has ended", () => {
    const finished = resolveAfterLife(denseBoard(), 0);
    expect(finished.status).toBe("finished");
    expect(getLegalMoves(finished)).toEqual([]);
    expect(isLegalMove(finished, { from: 0, to: 1 })).toBe(false);
    expect(() => applyMove(finished, { from: 0, to: 1 })).toThrow(/finished/);
  });
});

describe("Conway Life update", () => {
  it("leaves an empty board empty", () => {
    expect(evolveBoard(emptyBoard()).every((value) => value === EMPTY)).toBe(true);
  });

  it("kills lone cells and pairs through underpopulation", () => {
    const lone = put(emptyBoard(), [[6, 6, A]]);
    expect(countBoard(evolveBoard(lone))).toEqual({ black: 0, white: 0, cancer: 0 });

    const pair = put(emptyBoard(), [
      [6, 6, A],
      [6, 7, A],
    ]);
    expect(countBoard(evolveBoard(pair))).toEqual({ black: 0, white: 0, cancer: 0 });
  });

  it("keeps a 2×2 block alive unchanged, including its colour", () => {
    const blackBlock = putBlock(emptyBoard(), 6, 6, A);
    expect(evolveBoard(blackBlock)).toEqual(blackBlock);
    const whiteBlock = putBlock(emptyBoard(), 2, 8, B);
    expect(evolveBoard(whiteBlock)).toEqual(whiteBlock);
  });

  it("evolves an oscillator with a period of two", () => {
    const horizontal = put(emptyBoard(), [
      [6, 5, A],
      [6, 6, A],
      [6, 7, A],
    ]);
    const vertical = put(emptyBoard(), [
      [5, 6, A],
      [6, 6, A],
      [7, 6, A],
    ]);
    expect(evolveBoard(horizontal)).toEqual(vertical);
    expect(evolveBoard(vertical)).toEqual(horizontal);
  });

  it("kills an overcrowded live cell when a cell of another colour supplies the fourth neighbour", () => {
    // The A at D2 is in a 2×2 block and has three A neighbours. The B at C3
    // is its fourth live neighbour, so D2 dies; the other three A cells live.
    const board = putBlock(emptyBoard(), 0, 0, A);
    board[indexOf(2, 2)] = B;
    const next = evolveBoard(board);
    expect(next[indexOf(1, 1)]).toBe(EMPTY);
    expect(next[indexOf(0, 0)]).toBe(A);
    expect(next[indexOf(0, 1)]).toBe(A);
    expect(next[indexOf(1, 0)]).toBe(A);
    expect(next[indexOf(2, 2)]).toBe(EMPTY);
  });

  it("counts cancer cells as live neighbours too", () => {
    const board = putBlock(emptyBoard(), 0, 0, A);
    board[indexOf(2, 2)] = C;
    const next = evolveBoard(board);
    expect(next[indexOf(1, 1)]).toBe(EMPTY);
    expect(next[indexOf(0, 0)]).toBe(A);
    expect(next[indexOf(2, 2)]).toBe(EMPTY);
  });

  it("creates an own-colour birth from three same-colour parents", () => {
    const aParents = put(emptyBoard(), [
      [4, 4, A],
      [4, 5, A],
      [4, 6, A],
    ]);
    expect(evolveBoard(aParents)[indexOf(5, 5)]).toBe(A);

    const bParents = put(emptyBoard(), [
      [4, 4, B],
      [4, 5, B],
      [4, 6, B],
    ]);
    expect(evolveBoard(bParents)[indexOf(5, 5)]).toBe(B);
  });

  it.each([
    ["AAB", [A, A, B]],
    ["AAC", [A, A, C]],
    ["ABB", [A, B, B]],
    ["BBC", [B, B, C]],
    ["ACC", [A, C, C]],
    ["BCC", [B, C, C]],
    ["ABC", [A, B, C]],
    ["CCC", [C, C, C]],
  ])("creates a cancer cell from %s parents", (_label, parents) => {
    const board = put(emptyBoard(), [
      [4, 4, parents[0] as CellValue],
      [4, 5, parents[1] as CellValue],
      [4, 6, parents[2] as CellValue],
    ]);
    const next = evolveBoard(board);
    expect(next[indexOf(5, 5)]).toBe(CANCER);
  });

  it("updates every square simultaneously from the old board", () => {
    const horizontal = put(emptyBoard(), [
      [6, 5, A],
      [6, 6, A],
      [6, 7, A],
    ]);
    const next = evolveBoard(horizontal);
    // The two endpoints die, yet their old positions are evaluated for birth
    // from the old board. The centre survives, and two new cells are born.
    expect(next[indexOf(6, 5)]).toBe(EMPTY);
    expect(next[indexOf(6, 7)]).toBe(EMPTY);
    expect(next[indexOf(6, 6)]).toBe(A);
    expect(next[indexOf(5, 6)]).toBe(A);
    expect(next[indexOf(7, 6)]).toBe(A);
    expect(countBoard(next)).toEqual({ black: 3, white: 0, cancer: 0 });
  });

  it("does not wrap around the edges", () => {
    // Four corners would all be neighbours on a torus; here each has zero.
    const corners = put(emptyBoard(), [
      [0, 0, A],
      [0, BOARD_SIZE - 1, A],
      [BOARD_SIZE - 1, 0, A],
      [BOARD_SIZE - 1, BOARD_SIZE - 1, A],
    ]);
    expect(evolveBoard(corners).every((value) => value === EMPTY)).toBe(true);
    expect(evolveBoard(corners)).toHaveLength(CELL_COUNT);

    const oppositeEdges = put(emptyBoard(), [
      [6, 0, A],
      [6, BOARD_SIZE - 1, A],
    ]);
    expect(evolveBoard(oppositeEdges).every((value) => value === EMPTY)).toBe(true);
  });

  it("never invents board positions outside the 15×15 grid", () => {
    const board = put(emptyBoard(), [
      [0, 0, A],
      [0, 1, A],
      [1, 0, A],
    ]);
    const next = evolveBoard(board);
    expect(next).toHaveLength(CELL_COUNT);
    expect(next[indexOf(1, 1)]).toBe(A);
    expect(next.filter((value) => value !== EMPTY)).toHaveLength(4);
  });
});

describe("round resolution", () => {
  it("draws when both players are extinct after Life, even with cancer remaining", () => {
    expect(resolveAfterLife(emptyBoard(), 1).result).toEqual({
      winner: "draw",
      reason: "extinction",
    });
    const cancerOnly = put(emptyBoard(), [
      [5, 5, C],
      [5, 6, C],
      [6, 5, C],
    ]);
    const result = resolveAfterLife(cancerOnly, MAX_ROUNDS).result;
    expect(result).toEqual({ winner: "draw", reason: "extinction" });
  });

  it("awards an extinction win to the player who still has cells", () => {
    const onlyWhite = putBlock(emptyBoard(), 5, 5, B);
    expect(resolveAfterLife(onlyWhite, 12).result).toEqual({
      winner: "B",
      reason: "extinction",
    });
    const onlyBlack = putBlock(emptyBoard(), 5, 5, A);
    expect(resolveAfterLife(onlyBlack, MAX_ROUNDS).result).toEqual({
      winner: "A",
      reason: "extinction",
    });
  });

  it("continues with A to move while both gene pools are alive", () => {
    const board = twoBlocks();
    const next = resolveAfterLife(board, 7);
    expect(next.status).toBe("playing");
    expect(next.turn).toBe("A");
    expect(next.round).toBe(7);
    expect(next.result).toBeNull();
    expect(next.board).toBe(board);
  });

  it("declares a draw after round 511 if both players still have cells and A can move", () => {
    const next = resolveAfterLife(twoBlocks(), MAX_ROUNDS);
    expect(next.status).toBe("finished");
    expect(next.round).toBe(MAX_ROUNDS);
    expect(next.result).toEqual({ winner: "draw", reason: "round-limit" });
  });

  it("checks no-move loss before the round-511 draw", () => {
    const next = resolveAfterLife(denseBoard(), MAX_ROUNDS);
    expect(next.result).toEqual({ winner: "B", reason: "no-legal-move" });
  });

  it("only checks the player whose turn is next for a legal move", () => {
    // A can step into A1; B is completely sealed in. With A to move, only A's
    // mobility is tested. At the round limit that means a draw, not a B loss.
    const board = sealedBoard();
    expect(hasLegalMove(board, "A")).toBe(true);
    expect(hasLegalMove(board, "B")).toBe(false);

    const beforeLimit = resolveAfterLife(board, 10);
    expect(beforeLimit.status).toBe("playing");
    const atLimit = resolveAfterLife(board, MAX_ROUNDS);
    expect(atLimit.result).toEqual({ winner: "draw", reason: "round-limit" });
  });

  it("ends the match through Life after B's final move of round 511", () => {
    const board = emptyBoard();
    putBlock(board, 0, 0, A);
    putBlock(board, 10, 10, B);
    const state = playingState(board, "B", MAX_ROUNDS - 1);
    const move: Move = { from: indexOf(10, 10), to: indexOf(9, 9) };

    const next = applyMove(state, move);
    expect(next.round).toBe(MAX_ROUNDS);
    expect(next.status).toBe("finished");
    expect(next.result).toEqual({ winner: "draw", reason: "round-limit" });
    expect(countBoard(next.board)).toEqual({ black: 4, white: 3, cancer: 0 });
  });
});

describe("encoding, summaries and invariants", () => {
  it("round-trips a board through its record encoding", () => {
    const board = twoBlocks();
    const encoded = encodeBoard(board);
    expect(encoded).toHaveLength(CELL_COUNT);
    expect(decodeBoard(encoded)).toEqual(board);
    expect(() => decodeBoard("123")).toThrow(/225/);
    expect(() => decodeBoard("4".repeat(CELL_COUNT))).toThrow(/225/);
  });

  it("names squares in chess coordinates with row 1 at the top", () => {
    expect(squareName(indexOf(0, 0))).toBe("A1");
    expect(squareName(indexOf(0, 14))).toBe("O1");
    expect(squareName(indexOf(14, 0))).toBe("A15");
    expect(squareName(indexOf(14, 14))).toBe("O15");
    expect(boardToAscii(put(emptyBoard(), [[0, 0, A]]).slice())).toMatch(/^A\.{14}\n/);
  });

  it("summarises births and deaths of each type", () => {
    const before = put(emptyBoard(), [
      [6, 5, A],
      [6, 6, A],
      [6, 7, A],
    ]);
    const after = evolveBoard(before);
    const diff = diffBoards(before, after);
    expect(diff).toEqual({
      births: 2,
      deaths: 2,
      born: { black: 2, white: 0, cancer: 0 },
      lost: { black: 2, white: 0, cancer: 0 },
    });
  });

  it("runs random full games to a valid terminal state without exceptions", () => {
    const rng = makeRng(0x5eedc0de);

    for (let game = 0; game < 6; game += 1) {
      let state = createInitialState();
      let plies = 0;

      while (state.status === "playing") {
        const moves = getLegalMoves(state);
        expect(moves.length).toBeGreaterThan(0);
        const move = moves[Math.floor(rng() * moves.length)];
        if (!move) throw new Error("Expected a legal move.");
        const before = state;
        state = applyMove(state, move);
        plies += 1;
        expect(plies).toBeLessThanOrEqual(2 * MAX_ROUNDS);

        expect(state.board).toHaveLength(CELL_COUNT);
        expect(state.board.every((value) => value >= 0 && value <= 3)).toBe(true);
        expect(countBoard(state.board).cancer).toBeGreaterThanOrEqual(0);
        expect(before.status).toBe("playing");
        if (before.turn === "B" || state.status === "playing") {
          // A's non-terminal move leaves the round counter alone.
          if (before.turn === "A" && state.status === "playing") {
            expect(state.round).toBe(before.round);
            expect(state.turn).toBe("B");
          }
          if (before.turn === "B") expect(state.round).toBe(before.round + 1);
        }
      }

      expect(state.result).not.toBeNull();
      const result = state.result;
      if (!result) continue;
      const populations = countBoard(state.board);
      if (result.reason === "round-limit") {
        expect(state.round).toBe(MAX_ROUNDS);
        expect(populations.black).toBeGreaterThan(0);
        expect(populations.white).toBeGreaterThan(0);
        expect(hasLegalMove(state.board, "A")).toBe(true);
      } else if (result.reason === "no-legal-move") {
        expect(hasLegalMove(state.board, state.turn)).toBe(false);
        expect(populations.black).toBeGreaterThan(0);
        expect(populations.white).toBeGreaterThan(0);
        expect(result.winner).not.toBe("draw");
      } else {
        const winnerGone =
          result.winner === "A"
            ? populations.white === 0 && populations.black > 0
            : result.winner === "B"
              ? populations.black === 0 && populations.white > 0
              : populations.black === 0 && populations.white === 0;
        expect(winnerGone).toBe(true);
      }
    }
  });
});
