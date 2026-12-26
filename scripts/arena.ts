/**
 * Local sparring, benchmarking, and self-play record generation for the agents.
 *
 *   npm run arena -- --black oracle --white sage --games 2 --seed 7 --verbose
 *   npm run arena -- --black oracle --white oracle --games 100 --out data/selfplay.jsonl
 *
 * It uses the same pure engine, match controller, and Agent interface as the
 * browser game. Each --out line is a selfishgenes-record-v1 JSON object.
 */

import { appendFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  MAX_ROUNDS,
  countBoard,
  getLegalMoves,
  squareName,
} from "../src/engine/index";
import {
  AGENT_LIST,
  createAgentContext,
  getAgent,
  type AgentId,
} from "../src/ai/index";
import {
  DEFAULT_MATCH_CONFIG,
  actorForTurn,
  createInitialMatch,
  playMatchMove,
  serializeMatchRecord,
  type Match,
  type MatchConfig,
} from "../src/game/match";

function option(name: string, fallback: string): string {
  const index = process.argv.indexOf(`--${name}`);
  const value = index >= 0 ? process.argv[index + 1] : undefined;
  return value ?? fallback;
}

function numberOption(name: string, fallback: number): number {
  const parsed = Number(option(name, String(fallback)));
  return Number.isFinite(parsed) ? parsed : fallback;
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

const games = Math.max(1, Math.floor(numberOption("games", 1)));
const seed = Math.floor(numberOption("seed", 2026));
const blackId = option("black", "sage") as AgentId;
const whiteId = option("white", "sage") as AgentId;
const verbose = process.argv.includes("--verbose");
const recordsPath = option("out", "");

if (!AGENT_LIST.some((agent) => agent.id === blackId)) {
  console.error(
    `Unknown --black agent "${blackId}". Known Node arena agents: ${AGENT_LIST.map((agent) => agent.id).join(", ")}`,
  );
  process.exit(1);
}
if (!AGENT_LIST.some((agent) => agent.id === whiteId)) {
  console.error(
    `Unknown --white agent "${whiteId}". Known Node arena agents: ${AGENT_LIST.map((agent) => agent.id).join(", ")}`,
  );
  process.exit(1);
}
if (recordsPath) {
  mkdirSync(dirname(resolve(recordsPath)), { recursive: true });
}

async function playGame(matchSeed: number): Promise<void> {
  const config: MatchConfig = {
    ...DEFAULT_MATCH_CONFIG,
    mode: "cvc",
    blackAgent: blackId,
    whiteAgent: whiteId,
    tempo: "steady",
  };
  let match: Match = createInitialMatch(config, matchSeed);
  const durations: { A: number[]; B: number[] } = { A: [], B: [] };
  const started = performance.now();
  let ply = 0;

  while (match.game.status === "playing") {
    const player = match.game.turn;
    const actor = actorForTurn(match.config, match.game);
    if (actor.kind !== "computer") throw new Error("Arena matches require computer agents.");
    const agent = getAgent(actor.agentId);
    const legalMoves = getLegalMoves(match.game);
    const context = createAgentContext({
      seed: matchSeed,
      ply,
      turn: player,
      round: match.game.round,
    });

    const moveStarted = performance.now();
    const move = await agent.chooseMove({ state: match.game, legalMoves }, context);
    const elapsed = performance.now() - moveStarted;
    const playerDurations = player === "A" ? durations.A : durations.B;
    playerDurations.push(elapsed);

    match = playMatchMove(match, move);
    ply += 1;

    if (verbose) {
      const counts = countBoard(match.game.board);
      console.log(
        `${String(ply).padStart(3)} r${String(match.game.round).padStart(3)} ` +
          `${player === "A" ? "Black" : "White"} ` +
          `${squareName(move.from).padStart(3)} -> ${squareName(move.to).padEnd(3)}  ` +
          `B:${counts.black} W:${counts.white} C:${counts.cancer}  ` +
          `${elapsed.toFixed(0)}ms`,
      );
    }
  if (ply > 2 * MAX_ROUNDS + 1) {
      throw new Error("Game did not terminate within the round limit.");
    }
  }

  if (recordsPath) {
    appendFileSync(recordsPath, `${JSON.stringify(serializeMatchRecord(match))}\n`, "utf8");
  }

  const state = match.game;
  const counts = countBoard(state.board);
  const result = state.result;
  const winnerName =
    result?.winner === "A"
      ? `${blackId} (Black)`
      : result?.winner === "B"
        ? `${whiteId} (White)`
        : "Draw";
  console.log(
    JSON.stringify({
      seed: matchSeed,
      black: blackId,
      white: whiteId,
      winner: result?.winner ?? null,
      winnerName,
      reason: result?.reason ?? null,
      completedRounds: state.round,
      plies: ply,
      cells: counts,
      totalMs: Math.round(performance.now() - started),
      medianMoveMs: {
        black: Math.round(median(durations.A)),
        white: Math.round(median(durations.B)),
      },
      maxMoveMs: {
        black: Math.round(Math.max(...durations.A)),
        white: Math.round(Math.max(...durations.B)),
      },
    }),
  );
}

for (let index = 0; index < games; index += 1) {
  await playGame(seed + index);
}
