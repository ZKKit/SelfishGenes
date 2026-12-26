/**
 * Generate rules-parity fixtures from the canonical TypeScript engine for the
 * Python training environment.
 *
 *   npm run parity:fixtures
 *
 * The Python tests replay every recorded move and compare every snapshot, so
 * both implementations must agree on legal moves, Life updates, births, and
 * all terminal ordering.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  applyMove,
  CELL_COUNT,
  countBoard,
  createInitialState,
  encodeBoard,
  evolveBoard,
  getLegalMoves,
  type GameState,
  type Player,
} from "../src/engine/index";
import { createRng } from "../src/ai/index";

interface Snapshot {
  readonly board: string;
  readonly turn: Player;
  readonly round: number;
  readonly status: "playing" | "finished";
  readonly winner: "A" | "B" | "draw" | null;
  readonly reason: "extinction" | "no-legal-move" | "round-limit" | null;
}

function snapshot(state: GameState): Snapshot {
  return {
    board: encodeBoard(state.board),
    turn: state.turn,
    round: state.round,
    status: state.status,
    winner: state.result?.winner ?? null,
    reason: state.result?.reason ?? null,
  };
}

const initial = createInitialState();
const games: Array<{
  seed: number;
  moves: Array<{ from: number; to: number }>;
  states: Snapshot[];
  counts: { black: number; white: number; cancer: number };
}> = [];

for (const seed of [1101, 1102, 1103, 1104, 1105, 1106, 1107, 1108]) {
  let state = initial;
  const rng = createRng(seed);
  const moves: Array<{ from: number; to: number }> = [];
  const states: Snapshot[] = [snapshot(state)];

  while (state.status === "playing") {
    const legal = getLegalMoves(state);
    const move = legal[Math.floor(rng() * legal.length)];
    if (!move) throw new Error("Expected a legal move.");
    moves.push({ from: move.from, to: move.to });
    state = applyMove(state, move);
    states.push(snapshot(state));
    if (moves.length > 512) throw new Error("Game did not terminate.");
  }
  games.push({
    seed,
    moves,
    states,
    counts: countBoard(state.board),
  });
}

// Random boards exercise Life/S23, mixed-parent cancer births, and boundaries
// far beyond the patterns reached in the random games.
const lifeCases: Array<{ board: string; evolved: string }> = [];
const lifeRng = createRng(0x51f3c0de);
for (let sample = 0; sample < 40; sample += 1) {
  const board = Array.from({ length: CELL_COUNT }, () => {
    const roll = lifeRng();
    if (roll < 0.5) return 0 as const;
    if (roll < 0.7) return 1 as const;
    if (roll < 0.9) return 2 as const;
    return 3 as const;
  });
  const before = encodeBoard(board);
  const evolved = encodeBoard(evolveBoard(board));
  lifeCases.push({ board: before, evolved });
}

const fixture = {
  format: "selfishgenes-parity-v1",
  directions: [
    [-1, -1],
    [-1, 0],
    [-1, 1],
    [0, -1],
    [0, 1],
    [1, -1],
    [1, 0],
    [1, 1],
  ],
  actionLayout: `action = fromSquare * 8 + directionIndex; squares are row-major 0..${CELL_COUNT - 1}`,
  initial: {
    state: snapshot(initial),
    legalMoves: getLegalMoves(initial).map((move) => ({ from: move.from, to: move.to })),
  },
  games,
  lifeCases,
};

const outputPath = resolve("training/tests/fixtures/engine_parity.json");
mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, `${JSON.stringify(fixture, null, 2)}\n`, "utf8");
console.log(
  `Wrote ${outputPath}: ${games.length} games, ` +
    `${games.reduce((total, game) => total + game.moves.length, 0)} plies, ` +
    `${lifeCases.length} Life cases.`,
);
