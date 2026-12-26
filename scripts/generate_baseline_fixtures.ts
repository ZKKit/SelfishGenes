/**
 * Generate TypeScript reference values for the Python evaluation baselines:
 *   npm run parity:baselines
 * Covers static evaluation signs, the seeded RNG, and Sage/Oracle move choices.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRng } from "../src/ai/rng";
import { getAgent } from "../src/ai/agents";
import type { AgentContext, AgentId } from "../src/ai/types";
import { getLegalMoves, type CellValue, type GameState } from "../src/engine";
import { evaluateSettledBoard } from "../src/ai/evaluate";

type Snapshot = {
  board: string;
  turn: "A" | "B";
  round: number;
  status: "playing" | "finished";
  winner: string | null;
  reason: string | null;
};

type Fixture = {
  initial: { state: Snapshot };
  games: Array<{ states: Snapshot[] }>;
  lifeCases: Array<{ board: string }>;
};

const root = process.cwd();
const parity = JSON.parse(
  readFileSync(resolve(root, "training/tests/fixtures/engine_parity.json"), "utf8"),
) as Fixture;

function toGameState(snapshot: Snapshot): GameState {
  return {
    board: snapshot.board.split("").map(Number) as CellValue[],
    turn: snapshot.turn,
    round: snapshot.round,
    status: snapshot.status,
    result:
      snapshot.status === "finished" && snapshot.winner !== null && snapshot.reason !== null
        ? { winner: snapshot.winner as "A" | "B" | "draw", reason: snapshot.reason as never }
        : null,
    lastMove: null,
  };
}

const evaluations = parity.lifeCases.slice(0, 16).map(({ board }) => {
  const cells = board.split("").map(Number) as CellValue[];
  return {
    board,
    forA: evaluateSettledBoard(cells, "A"),
    forB: evaluateSettledBoard(cells, "B"),
  };
});

const rngChecks = [11, 123456789].map((seed) => {
  const rng = createRng(seed);
  return { seed, outputs: Array.from({ length: 4 }, () => rng()) };
});

const cases: Array<{
  state: Snapshot;
  agent: AgentId;
  seed: number;
  move: { from: number; to: number };
}> = [];

const seen = new Set<string>();
const candidateStates = parity.games.flatMap((game) =>
  [0, 4, 8, 12, 16, 20].map((ply) => game.states[ply]).filter((state): state is Snapshot => Boolean(state)),
);
const chosenStates: Snapshot[] = [];
for (const snapshot of candidateStates) {
  const key = `${snapshot.turn}:${snapshot.round}:${snapshot.board}`;
  if (seen.has(key)) continue;
  seen.add(key);
  chosenStates.push(snapshot);
}
const playable = chosenStates
  .map((snapshot) => {
    const state = toGameState(snapshot);
    return { snapshot, state, legalMoves: getLegalMoves(state) };
  })
  .filter(({ legalMoves }) => legalMoves.length > 0);
const opening = playable.find(
  ({ snapshot }) => snapshot.turn === "A" && snapshot.round === 0,
);
const sparse = [...playable].sort(
  (left, right) => left.legalMoves.length - right.legalMoves.length,
)[0];
const selections = [
  ...(opening ? [{ state: opening, seeds: [11, 29] }] : []),
  ...(sparse && sparse.snapshot !== opening?.snapshot ? [{ state: sparse, seeds: [11] }] : []),
];
for (const { state: sample, seeds } of selections) {
  for (const agentId of ["sage", "oracle"] as const) {
    for (const seed of seeds) {
      const context: AgentContext = { rng: createRng(seed) };
      const move = await getAgent(agentId).chooseMove(sample, context);
      cases.push({ state: sample.snapshot, agent: agentId, seed, move });
    }
  }
}

const out = {
  format: "selfishgenes-baseline-parity-v1",
  evaluations,
  rngChecks,
  moves: cases,
};
writeFileSync(
  resolve(root, "training/tests/fixtures/baseline_parity.json"),
  JSON.stringify(out, null, 2) + "\n",
  "utf8",
);
console.log(
  `Wrote baseline_parity.json: ${evaluations.length} evaluations, ` +
    `${rngChecks.length} RNG checks, ${cases.length} move cases.`,
);
