import { describe, expect, it } from "vitest";
import {
  BLACK,
  BOARD_SIZE,
  CELL_COUNT,
  MAX_ROUNDS,
  WHITE,
  applyMove,
  applyMoveBeforeLife,
  decodeBoard,
  diffBoards,
  getLegalMoves,
  indexOf,
  type CellValue,
  type GameState,
} from "../engine";
import {
  DEFAULT_MATCH_CONFIG,
  acknowledgeLife,
  actorFor,
  actorForTurn,
  buildBeforeLifeSnapshots,
  createInitialMatch,
  displayRound,
  playMatchMove,
  progressPercent,
  resultCopy,
  serializeMatchRecord,
  type Match,
  type MatchConfig,
} from "./match";

function config(patch: Partial<MatchConfig>): MatchConfig {
  return { ...DEFAULT_MATCH_CONFIG, ...patch };
}

function sealedStartingMatch(): Match {
  const board = new Array<CellValue>(CELL_COUNT).fill(BLACK);
  for (let index = 0; index < CELL_COUNT; index += 1) {
    if (Math.floor(index / BOARD_SIZE) >= 11) board[index] = WHITE;
  }
  board[0] = 0;
  const game: GameState = {
    board,
    turn: "A",
    round: 0,
    status: "playing",
    result: null,
    lastMove: null,
  };
  return { config: config({ mode: "hvh" }), seed: 1, game, history: [], pendingLife: null };
}

describe("match configuration", () => {
  it("resolves human and computer actors for all three modes", () => {
    const hvh = config({ mode: "hvh" });
    expect(actorFor(hvh, "A")).toMatchObject({ kind: "human", label: "Human", player: "A" });
    expect(actorFor(hvh, "B")).toMatchObject({ kind: "human", label: "Human", player: "B" });

    const hvcBlack = config({ mode: "hvc", humanSide: "A", computerAgent: "oracle" });
    expect(actorFor(hvcBlack, "A")).toMatchObject({ kind: "human", label: "You", player: "A" });
    expect(actorFor(hvcBlack, "B")).toMatchObject({
      kind: "computer",
      label: "Sage",
      agentId: "oracle",
      player: "B",
    });

    const hvcWhite = config({ mode: "hvc", humanSide: "B", computerAgent: "sage" });
    expect(actorFor(hvcWhite, "A")).toMatchObject({
      kind: "computer",
      label: "Starter",
      agentId: "sage",
    });
    expect(actorFor(hvcWhite, "B")).toMatchObject({ kind: "human", label: "You" });

    const cvc = config({ mode: "cvc", blackAgent: "drift", whiteAgent: "oracle" });
    expect(actorFor(cvc, "A")).toMatchObject({
      kind: "computer",
      label: "Drift",
      agentId: "drift",
    });
    expect(actorFor(cvc, "B")).toMatchObject({
      kind: "computer",
      label: "Sage",
      agentId: "oracle",
    });
  });

  it("creates a fresh match with the engine's opening position and no Life update", () => {
    const match = createInitialMatch(DEFAULT_MATCH_CONFIG, 12345);
    expect(match.seed).toBe(12345);
    expect(match.history).toEqual([]);
    expect(match.game.round).toBe(0);
    expect(match.game.turn).toBe("A");
    expect(match.game.status).toBe("playing");
    expect(match.game.lastMove).toBeNull();
    expect(match.config).toEqual(DEFAULT_MATCH_CONFIG);
    expect(match.config).not.toBe(DEFAULT_MATCH_CONFIG);
    expect(actorForTurn(match.config, match.game)).toMatchObject({ kind: "human" });
    expect(displayRound(match.game)).toBe(1);
    expect(progressPercent(match.game)).toBe(0);
  });
});

describe("playing match moves", () => {
  it("annotates a full round with actor, round, and Life summary", () => {
    const start = createInitialMatch(
      config({ mode: "hvc", humanSide: "A", computerAgent: "sage" }),
      777,
    );
    const before = start.game;
    const aMove = { from: indexOf(0, 1), to: indexOf(0, 0) };
    const afterA = playMatchMove(start, aMove);

    expect(start.history).toHaveLength(0);
    expect(start.game).toBe(before);
    expect(before.turn).toBe("A");
    expect(afterA.history).toHaveLength(1);
    expect(afterA.history[0]).toMatchObject({
      ply: 1,
      round: 1,
      player: "A",
      actorLabel: "You",
      actorKind: "human",
      move: aMove,
      evolution: null,
      result: null,
    });
    expect(afterA.game.turn).toBe("B");
    expect(afterA.game.round).toBe(0);

    const bOptions = getLegalMoves(afterA.game);
    expect(bOptions.length).toBeGreaterThan(0);
    const bMove = bOptions[Math.floor(bOptions.length / 2)];
    if (!bMove) throw new Error("Expected a legal B move.");
    const afterB = playMatchMove(afterA, bMove);

    expect(afterB.history).toHaveLength(2);
    const bEntry = afterB.history[1];
    expect(bEntry).toMatchObject({
      ply: 2,
      round: 1,
      player: "B",
      actorLabel: "Starter",
      actorKind: "computer",
      move: bMove,
      evolution: null,
      result: null,
    });
    expect(afterB.pendingLife).toEqual({ A: false, B: false });
    expect(afterB.game).toEqual(applyMoveBeforeLife(afterA.game, bMove));
    expect(afterB.game.round).toBe(0);
    expect(afterB.game.turn).toBe("A");
    expect(displayRound(afterB.game)).toBe(1);
    expect(progressPercent(afterB.game)).toBe(0);
    expect(() => playMatchMove(afterB, { from: indexOf(1, 1), to: indexOf(0, 1) })).toThrow(
      /pending Life update/,
    );

    const afterAckA = acknowledgeLife(afterB, "A");
    expect(afterAckA.pendingLife).toEqual({ A: true, B: false });
    expect(afterAckA.history[1]?.evolution).toBeNull();
    expect(afterAckA.game).toEqual(afterB.game);
    expect(acknowledgeLife(afterAckA, "A")).toBe(afterAckA);

    const afterAckB = acknowledgeLife(afterAckA, "B");
    expect(afterAckB.pendingLife).toBeNull();
    expect(afterAckB.game).toEqual(applyMove(afterA.game, bMove));
    expect(afterAckB.history[1]?.evolution).toEqual(
      diffBoards(afterA.game.board, afterAckB.game.board),
    );
    expect(afterAckB.history[1]?.result).toBeNull();
    expect(afterB.history[1]?.evolution).toBeNull();
    expect(bEntry?.evolution).toBeNull();
    expect(afterAckB.game.round).toBe(1);
    expect(afterAckB.game.turn).toBe("A");
    expect(displayRound(afterAckB.game)).toBe(2);
    expect(progressPercent(afterAckB.game)).toBeCloseTo(100 / MAX_ROUNDS, 10);

    const beforeLife = buildBeforeLifeSnapshots(afterAckB.history).get(2);
    expect(beforeLife).toEqual(afterB.game);
    expect(afterA.history).toHaveLength(1);
    expect(afterA.game.turn).toBe("B");
  });

  it("records a terminal move and its result", () => {
    const start = sealedStartingMatch();
    const next = playMatchMove(start, { from: indexOf(1, 1), to: indexOf(0, 0) });
    expect(next.game.status).toBe("finished");
    expect(next.game.result).toEqual({ winner: "A", reason: "no-legal-move" });
    expect(next.history[0]).toMatchObject({
      ply: 1,
      round: 1,
      player: "A",
      evolution: null,
      result: { winner: "A", reason: "no-legal-move" },
    });
    expect(displayRound(next.game)).toBe(1);
    expect(progressPercent(next.game)).toBe(0);
  });
});

describe("result and record presentation", () => {
  it("writes distinct copy for every terminal reason", () => {
    const blackWin = resultCopy({ winner: "A", reason: "extinction" });
    expect(blackWin.headline).toBe("Black prevails.");
    expect(blackWin.tone).toBe("black");
    expect(blackWin.detail).toMatch(/White cell perished/);

    const whiteWin = resultCopy({ winner: "B", reason: "no-legal-move" });
    expect(whiteWin.headline).toBe("White prevails.");
    expect(whiteWin.tone).toBe("white");
    expect(whiteWin.detail).toMatch(/Black had no legal move/);

    const mutual = resultCopy({ winner: "draw", reason: "extinction" });
    expect(mutual.tone).toBe("draw");
    expect(mutual.detail).toMatch(/same Life update/);

    const horizon = resultCopy({ winner: "draw", reason: "round-limit" });
    expect(horizon.tone).toBe("draw");
    expect(horizon.detail).toMatch(/511 rounds/);
    expect(new Set([blackWin.headline, whiteWin.headline, mutual.headline, horizon.headline]).size).toBe(4);
  });

  it("serializes an inspectable, JSON-safe match record", () => {
    let match = createInitialMatch(DEFAULT_MATCH_CONFIG, 2026);
    const aMove = { from: indexOf(0, 1), to: indexOf(0, 0) };
    match = playMatchMove(match, aMove);
    const bMove = getLegalMoves(match.game)[0];
    if (!bMove) throw new Error("Expected a legal B move.");
    match = playMatchMove(match, bMove);
    match = acknowledgeLife(acknowledgeLife(match, "A"), "B");

    const record = serializeMatchRecord(match);
    expect(record.format).toBe("selfishgenes-record-v1");
    expect(record.engine).toBe("selfishgenes-engine-v1");
    expect(record.seed).toBe(2026);
    expect(record.completedRounds).toBe(1);
    expect(record.result).toBeNull();
    expect(record.history).toHaveLength(2);
    expect(record.pendingLife).toBeNull();
    expect(decodeBoard(record.finalBoard)).toEqual(match.game.board);
    expect(record.populations.black + record.populations.white + record.populations.cancer).toBeGreaterThan(0);
    expect(JSON.parse(JSON.stringify(record))).toEqual(record);
  });
});
