import { describe, expect, it } from "vitest";
import { createRng } from "../ai/rng";
import { MAX_ROUNDS, createInitialState, getLegalMoves, indexOf } from "../engine";
import {
  DEFAULT_MATCH_CONFIG,
  acknowledgeLife,
  buildMatchTimeline,
  createInitialMatch,
  playMatchMove,
  serializeMatchRecord,
  type Match,
  type MatchConfig,
} from "./match";
import { RecordImportError, restoreMatchFromRecord } from "./record";

const CVC_DRIFT: MatchConfig = {
  ...DEFAULT_MATCH_CONFIG,
  mode: "cvc",
  blackAgent: "drift",
  whiteAgent: "drift",
  tempo: "steady",
};

const HVC_WHITE: MatchConfig = {
  ...DEFAULT_MATCH_CONFIG,
  mode: "hvc",
  humanSide: "B",
  computerAgent: "sage",
};

function playOut(config: MatchConfig, seed: number): Match {
  let match = createInitialMatch(config, seed);
  const rng = createRng(seed ^ 0x9e3779b9);
  while (match.game.status === "playing" && match.history.length < 2 * MAX_ROUNDS) {
    const moves = getLegalMoves(match.game);
    const move = moves[Math.min(moves.length - 1, Math.floor(rng() * moves.length))];
    if (!move) throw new Error("Expected a legal move.");
    match = playMatchMove(match, move);
    if (match.pendingLife) {
      match = acknowledgeLife(acknowledgeLife(match, "A"), "B");
    }
  }
  return match;
}

function roundTrip(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value)) as unknown;
}

const finishedMatch = playOut(CVC_DRIFT, 4242);

function tamperedRecord(): any {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return roundTrip(serializeMatchRecord(finishedMatch)) as any;
}

describe("record round-trips", () => {
  it("rebuilds a finished match exactly, including annotations", () => {
    expect(finishedMatch.game.status).toBe("finished");
    const record = serializeMatchRecord(finishedMatch);
    const restored = restoreMatchFromRecord(roundTrip(record));

    expect(restored.wasFinished).toBe(true);
    expect(restored.match).toEqual(finishedMatch);
    expect(serializeMatchRecord(restored.match)).toEqual(roundTrip(record));
  });

  it("rebuilds an in-progress match that can be continued identically", () => {
    let partial = createInitialMatch(HVC_WHITE, 2026);
    const rng = createRng(17);
    for (let ply = 0; ply < 3; ply += 1) {
      const moves = getLegalMoves(partial.game);
      const move = moves[Math.floor(rng() * moves.length)];
      if (!move) throw new Error("Expected a legal move.");
      partial = playMatchMove(partial, move);
      if (partial.pendingLife) {
        partial = acknowledgeLife(acknowledgeLife(partial, "A"), "B");
      }
    }

    const record = serializeMatchRecord(partial);
    expect(record.result).toBeNull();
    const restored = restoreMatchFromRecord(roundTrip(record));
    expect(restored.wasFinished).toBe(false);
    expect(restored.match).toEqual(partial);

    const timeline = buildMatchTimeline(restored.match.history);
    expect(timeline).toHaveLength(4);
    expect(timeline[0]).toEqual(createInitialState());
    expect(timeline.map((state) => state.turn)).toEqual(["A", "B", "A", "B"]);
    expect(timeline.map((state) => state.round)).toEqual([0, 0, 1, 1]);
    expect(timeline[1]?.lastMove).toEqual(restored.match.history[0]?.move);
    expect(timeline.at(-1)).toEqual(restored.match.game);

    const nextMoves = getLegalMoves(restored.match.game);
    const nextMove = nextMoves[0];
    if (!nextMove) throw new Error("Expected a next move.");
    const continuedOriginal = playMatchMove(partial, nextMove);
    const continuedRestored = playMatchMove(restored.match, nextMove);
    expect(continuedRestored).toEqual(continuedOriginal);
  });

  it("accepts a record exported at the untouched opening position", () => {
    const opening = createInitialMatch(HVC_WHITE, 77);
    const record = serializeMatchRecord(opening);
    const restored = restoreMatchFromRecord(roundTrip(record));

    expect(restored.wasFinished).toBe(false);
    expect(restored.match).toEqual(opening);
    expect(buildMatchTimeline(restored.match.history)).toEqual([createInitialState()]);
  });

  it("round-trips a pending Life phase, including a partial acknowledgement", () => {
    let match = createInitialMatch(HVC_WHITE, 2026);
    match = playMatchMove(match, { from: indexOf(0, 1), to: indexOf(0, 0) });
    const bMove = getLegalMoves(match.game)[0];
    if (!bMove) throw new Error("Expected a legal White move.");
    match = playMatchMove(match, bMove);
    expect(match.pendingLife).toEqual({ A: false, B: false });
    match = acknowledgeLife(match, "A");
    expect(match.pendingLife).toEqual({ A: true, B: false });

    const record = serializeMatchRecord(match);
    expect(record.completedRounds).toBe(0);
    expect(record.pendingLife).toEqual({ A: true, B: false });
    expect(record.history.at(-1)?.evolution).toBeNull();
    const restored = restoreMatchFromRecord(roundTrip(record));
    expect(restored.wasFinished).toBe(false);
    expect(restored.match).toEqual(match);

    const completed = acknowledgeLife(restored.match, "B");
    expect(completed.pendingLife).toBeNull();
    expect(completed.game.round).toBe(1);
    expect(completed.history.at(-1)?.evolution).not.toBeNull();
  });
});

describe("record validation", () => {
  it("rejects non-objects, unknown versions, and bad configuration", () => {
    expect(() => restoreMatchFromRecord(null)).toThrow(RecordImportError);
    expect(() => restoreMatchFromRecord(null)).toThrow(/JSON object/i);

    const wrongFormat = tamperedRecord();
    wrongFormat.format = "other-game-v1";
    expect(() => restoreMatchFromRecord(wrongFormat)).toThrow(/Unsupported record format/);

    const wrongEngine = tamperedRecord();
    wrongEngine.engine = "another-engine";
    expect(() => restoreMatchFromRecord(wrongEngine)).toThrow(/Unsupported engine version/);

    const badMode = tamperedRecord();
    badMode.config.mode = "solo";
    expect(() => restoreMatchFromRecord(badMode)).toThrow(/Record mode/);

    const badAgent = tamperedRecord();
    badAgent.config.whiteAgent = "mystery-agent";
    expect(() => restoreMatchFromRecord(badAgent)).toThrow(/unknown agent/i);
  });

  it("rejects an illegal or tampered move and a wrong actor annotation", () => {
    const illegal = tamperedRecord();
    illegal.history[0].move.to = illegal.history[0].move.from;
    expect(() => restoreMatchFromRecord(illegal)).toThrow(/Move 1 is not legal/);

    const wrongActor = tamperedRecord();
    wrongActor.history[0].actorLabel = "Mallory";
    expect(() => restoreMatchFromRecord(wrongActor)).toThrow(
      /Move 1 does not match the configured player/,
    );
  });

  it("rejects a forged Life summary, wrong round, and wrong player", () => {
    const life = tamperedRecord();
    life.history[1].evolution.births += 1;
    expect(() => restoreMatchFromRecord(life)).toThrow(
      /Move 2 has an incorrect Life-update summary/,
    );

    const round = tamperedRecord();
    round.history[0].round = 2;
    expect(() => restoreMatchFromRecord(round)).toThrow(/Move 1 has the wrong round number/);

    const player = tamperedRecord();
    player.history[0].player = "B";
    expect(() => restoreMatchFromRecord(player)).toThrow(/Move 1 is attributed to the wrong player/);
  });

  it("rejects truncated histories, extra moves, and mismatched result or board", () => {
    const truncated = tamperedRecord();
    truncated.history.pop();
    expect(() => restoreMatchFromRecord(truncated)).toThrow(/declares a result|does not match/i);

    const extra = tamperedRecord();
    extra.history.push(extra.history.at(-1));
    expect(() => restoreMatchFromRecord(extra)).toThrow(/already ended/);

    const wrongResult = tamperedRecord();
    wrongResult.result.winner = wrongResult.result.winner === "A" ? "B" : "A";
    expect(() => restoreMatchFromRecord(wrongResult)).toThrow(/record result does not match/);

    const wrongBoard = tamperedRecord();
    wrongBoard.finalBoard = (wrongBoard.finalBoard[0] === "0" ? "1" : "0") + wrongBoard.finalBoard.slice(1);
    expect(() => restoreMatchFromRecord(wrongBoard)).toThrow(/final board does not match/);
  });

  it("rejects mismatched final counts and completed-round count", () => {
    const counts = tamperedRecord();
    counts.populations.black += 1;
    expect(() => restoreMatchFromRecord(counts)).toThrow(/population counts do not match/);

    const rounds = tamperedRecord();
    rounds.completedRounds += 1;
    expect(() => restoreMatchFromRecord(rounds)).toThrow(/completed-round/);
  });

  it("rejects a malformed history entry before trying to replay it", () => {
    const malformed = tamperedRecord();
    malformed.history[0] = null;
    expect(() => restoreMatchFromRecord(malformed)).toThrow(/Move 1 is missing or malformed/);

    const missingHistory = tamperedRecord();
    delete missingHistory.history;
    expect(() => restoreMatchFromRecord(missingHistory)).toThrow(/move history is missing/);
  });
});

describe("buildMatchTimeline", () => {
  it("returns one snapshot per ply plus the opening and final positions", () => {
    const timeline = buildMatchTimeline(finishedMatch.history);
    expect(timeline).toHaveLength(finishedMatch.history.length + 1);
    expect(timeline[0]).toEqual(createInitialState());
    expect(timeline.at(-1)).toEqual(finishedMatch.game);

    const halfway = Math.floor(finishedMatch.history.length / 2);
    const midState = timeline[halfway];
    expect(midState?.lastMove).toEqual(finishedMatch.history[halfway - 1]?.move);
    expect(midState?.status).toBe("playing");
    expect(timeline[0]).not.toBe(timeline[1]);
  });
});
