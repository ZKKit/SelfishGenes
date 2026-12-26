import { getAgentDescriptor } from "../ai";
import {
  CELL_COUNT,
  MAX_ROUNDS,
  countBoard,
  createInitialState,
  encodeBoard,
  isLegalMove,
  type GameResult,
  type LifeDiff,
  type Move,
} from "../engine";
import {
  MODES,
  TEMPOS,
  acknowledgeLife,
  actorFor,
  playMatchMove,
  type LifeAcknowledgements,
  type GameMode,
  type Match,
  type MatchConfig,
  type Tempo,
} from "./match";

/** A user-facing validation failure while importing a match record. */
export class RecordImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RecordImportError";
  }
}

export interface ImportedMatch {
  readonly match: Match;
  /** True when the imported record already contains a finished match. */
  readonly wasFinished: boolean;
}

type UnknownRecord = Record<string, unknown>;

function isObject(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function fail(message: string): never {
  throw new RecordImportError(message);
}

function isOneOf<T extends string>(value: unknown, values: readonly T[]): value is T {
  return typeof value === "string" && (values as readonly string[]).includes(value);
}

function readAgent(value: unknown, field: string): string {
  if (typeof value !== "string" || getAgentDescriptor(value) === null) {
    fail(`Record configuration uses an unknown agent for ${field}.`);
  }
  return value;
}

function readConfig(raw: unknown): MatchConfig {
  if (!isObject(raw)) fail("The match configuration is missing or invalid.");
  if (!isOneOf(raw.mode, MODES)) fail('Record mode must be "hvh", "hvc", or "cvc".');
  if (raw.humanSide !== "A" && raw.humanSide !== "B") {
    fail('Record humanSide must be "A" or "B".');
  }
  if (!isOneOf(raw.tempo, TEMPOS)) {
    fail("Record tempo must be relaxed, steady, brisk, or blitz.");
  }

  const mode: GameMode = raw.mode;
  const humanSide: "A" | "B" = raw.humanSide;
  const tempo: Tempo = raw.tempo;
  return {
    mode,
    humanSide,
    computerAgent: readAgent(raw.computerAgent, "the human-vs-computer opponent"),
    blackAgent: readAgent(raw.blackAgent, "Black in computer-vs-computer"),
    whiteAgent: readAgent(raw.whiteAgent, "White in computer-vs-computer"),
    tempo,
  };
}

function readResult(raw: unknown, label: string): GameResult {
  if (!isObject(raw)) fail(`${label} is missing or invalid.`);
  if (raw.winner !== "A" && raw.winner !== "B" && raw.winner !== "draw") {
    fail(`${label} has an invalid winner.`);
  }
  if (
    raw.reason !== "extinction" &&
    raw.reason !== "no-legal-move" &&
    raw.reason !== "round-limit"
  ) {
    fail(`${label} has an invalid reason.`);
  }
  return { winner: raw.winner, reason: raw.reason };
}

function readPendingLife(raw: unknown): LifeAcknowledgements | null {
  if (raw === undefined || raw === null) return null;
  if (
    !isObject(raw) ||
    typeof raw.A !== "boolean" ||
    typeof raw.B !== "boolean"
  ) {
    fail("The pending Life acknowledgement state is missing or invalid.");
  }
  if (raw.A && raw.B) {
    fail("A pending Life update cannot already have both acknowledgements.");
  }
  return { A: raw.A, B: raw.B };
}

function readMove(raw: unknown, ply: number): Move {
  if (
    !isObject(raw) ||
    typeof raw.from !== "number" ||
    typeof raw.to !== "number" ||
    !Number.isInteger(raw.from) ||
    !Number.isInteger(raw.to)
  ) {
    fail(`Move ${ply} has an invalid from/to pair.`);
  }
  return { from: raw.from, to: raw.to };
}

function sameResult(raw: unknown, computed: GameResult | null): boolean {
  if (computed === null) return raw === null;
  if (!isObject(raw)) return false;
  return raw.winner === computed.winner && raw.reason === computed.reason;
}

function sameEvolution(raw: unknown, computed: LifeDiff | null): boolean {
  if (computed === null) return raw === null;
  if (!isObject(raw) || !isObject(raw.born) || !isObject(raw.lost)) return false;
  return (
    raw.births === computed.births &&
    raw.deaths === computed.deaths &&
    raw.born.black === computed.born.black &&
    raw.born.white === computed.born.white &&
    raw.born.cancer === computed.born.cancer &&
    raw.lost.black === computed.lost.black &&
    raw.lost.white === computed.lost.white &&
    raw.lost.cancer === computed.lost.cancer
  );
}

/**
 * Validate a parsed selfishgenes-record-v1 object and rebuild the complete
 * Match (config, seed, position, annotated history) by replaying its moves.
 *
 * Every recorded annotation is checked against the pure engine. Tampered,
 * truncated, out-of-turn, or internally inconsistent records are rejected with
 * a RecordImportError explaining the first problem found.
 */
export function restoreMatchFromRecord(input: unknown): ImportedMatch {
  if (!isObject(input)) fail("The file must contain a JSON object at its top level.");
  if (input.format !== "selfishgenes-record-v1") {
    fail("Unsupported record format. Expected selfishgenes-record-v1.");
  }
  if (input.engine !== "selfishgenes-engine-v1") {
    fail("Unsupported engine version. Expected selfishgenes-engine-v1.");
  }
  if (
    typeof input.seed !== "number" ||
    !Number.isInteger(input.seed) ||
    input.seed < 0 ||
    input.seed > 0xffff_ffff
  ) {
    fail("The record seed is missing or invalid.");
  }
  const config = readConfig(input.config);
  if (!Array.isArray(input.history)) fail("The move history is missing or invalid.");
  if (input.history.length > 2 * MAX_ROUNDS) {
    fail("The move history is too long: a match has at most 510 moves.");
  }
  if (
    typeof input.completedRounds !== "number" ||
    !Number.isInteger(input.completedRounds) ||
    input.completedRounds < 0 ||
    input.completedRounds > MAX_ROUNDS
  ) {
    fail("The completed-round count is missing or invalid.");
  }
  if (!isObject(input.populations)) fail("The final population counts are missing or invalid.");
  if (
    typeof input.finalBoard !== "string" ||
    new RegExp(`^[0-3]{${CELL_COUNT}}$`).test(input.finalBoard) === false
  ) {
    fail("The final board encoding is missing or invalid.");
  }
  // Validate the shape early; consistency with the reconstructed state is
  // checked after the move loop.
  if (input.result !== null) readResult(input.result, "Record result");
  const recordedPending = readPendingLife(input.pendingLife);

  let match: Match = {
    config,
    seed: input.seed,
    game: createInitialState(),
    history: [],
    pendingLife: null,
  };

  for (let index = 0; index < input.history.length; index += 1) {
    const ply = index + 1;
    if (match.game.status !== "playing") {
      fail(`Move ${ply} appears after the match has already ended.`);
    }
    const rawEntry = input.history[index];
    if (!isObject(rawEntry)) fail(`Move ${ply} is missing or malformed.`);
    if (rawEntry.ply !== ply) fail(`Move ${ply} has the wrong move number.`);
    if (rawEntry.player !== match.game.turn) {
      fail(`Move ${ply} is attributed to the wrong player.`);
    }
    if (rawEntry.round !== match.game.round + 1) {
      fail(`Move ${ply} has the wrong round number.`);
    }

    const expectedActor = actorFor(config, match.game.turn);
    if (
      rawEntry.actorKind !== expectedActor.kind ||
      rawEntry.actorLabel !== expectedActor.label
    ) {
      fail(`Move ${ply} does not match the configured player.`);
    }

    const move = readMove(rawEntry.move, ply);
    if (!isLegalMove(match.game, move)) {
      fail(`Move ${ply} is not legal in the reconstructed position.`);
    }

    const next = playMatchMove(match, move);
    const finalPendingEntry =
      recordedPending !== null && index === input.history.length - 1;
    const settled =
      next.pendingLife && !finalPendingEntry
        ? acknowledgeLife(acknowledgeLife(next, "A"), "B")
        : next;
    const expectedEntry = settled.history[settled.history.length - 1];
    if (!expectedEntry) fail(`Could not reconstruct move ${ply}.`);
    if (!sameEvolution(rawEntry.evolution, expectedEntry.evolution)) {
      fail(`Move ${ply} has an incorrect Life-update summary.`);
    }
    if (!sameResult(rawEntry.result, expectedEntry.result)) {
      fail(`Move ${ply} has an incorrect result annotation.`);
    }
    match = settled;
  }

  if (recordedPending !== null) {
    if (!match.pendingLife) {
      fail("The record declares a pending Life update, but its history is not pending.");
    }
    for (const player of ["A", "B"] as const) {
      if (recordedPending[player]) match = acknowledgeLife(match, player);
    }
    if (
      !match.pendingLife ||
      match.pendingLife.A !== recordedPending.A ||
      match.pendingLife.B !== recordedPending.B
    ) {
      fail("The pending Life acknowledgement state does not match the move history.");
    }
  } else if (match.pendingLife) {
    fail("The record ends before the pending Life update is acknowledged.");
  }

  if (match.game.status === "finished") {
    if (input.result === null) {
      fail("The match is finished, but the record has no result.");
    }
    const recordedResult = readResult(input.result, "Record result");
    if (!sameResult(recordedResult, match.game.result)) {
      fail("The record result does not match its move history.");
    }
  } else if (input.result !== null) {
    fail("The record declares a result, but its move history is still in progress.");
  }

  if (input.completedRounds !== match.game.round) {
    fail("The completed-round count does not match the move history.");
  }
  const expectedCounts = countBoard(match.game.board);
  if (
    input.populations.black !== expectedCounts.black ||
    input.populations.white !== expectedCounts.white ||
    input.populations.cancer !== expectedCounts.cancer
  ) {
    fail("The final population counts do not match the move history.");
  }
  if (input.finalBoard !== encodeBoard(match.game.board)) {
    fail("The final board does not match the move history.");
  }

  return { match, wasFinished: match.game.status === "finished" };
}
