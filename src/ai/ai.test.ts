import { describe, expect, it } from "vitest";
import {
  BLACK,
  BOARD_SIZE,
  CANCER,
  CELL_COUNT,
  EMPTY,
  WHITE,
  applyMove,
  createInitialState,
  getLegalMoves,
  indexOf,
  type Board,
  type CellValue,
  type GameState,
  type Move,
} from "../engine";
import {
  AGENT_LIST,
  ORACLE_BRANCH_WIDTH,
  ORACLE_BEAM_WIDTH,
  ORACLE_DEPTH,
  ORACLE_HARD_BEAM_WIDTH,
  ORACLE_HARD_BRANCH_WIDTH,
  ORACLE_HARD_MAX_DEPTH,
  SAGE_DEPTH,
  createAgentContext,
  createRng,
  evaluatePosition,
  evaluateSettledBoard,
  getAgent,
  getAgentDescriptor,
  hashSeed,
  scoreResult,
  terminalScore,
  type AgentContext,
  type AgentId,
  type AgentRequest,
} from "./index";

function rngFor(seed = 1): () => number {
  return createRng(hashSeed("test", seed));
}

function makeRequest(state: GameState): AgentRequest {
  return { state, legalMoves: getLegalMoves(state) };
}

function makeContext(seed = 77, signal?: AbortSignal): AgentContext {
  const context: AgentContext = { rng: createRng(seed) };
  return signal ? { ...context, signal } : context;
}

function emptyBoard(): CellValue[] {
  return new Array<CellValue>(CELL_COUNT).fill(EMPTY);
}

function sealedBoard(): CellValue[] {
  const board = emptyBoard();
  for (let index = 0; index < CELL_COUNT; index += 1) {
    board[index] = Math.floor(index / BOARD_SIZE) < 11 ? BLACK : WHITE;
  }
  board[0] = EMPTY;
  return board;
}

function playingState(board: Board, turn: "A" | "B" = "A", round = 0): GameState {
  return { board, turn, round, status: "playing", result: null, lastMove: null };
}

/** A compact position used for agent tests that do not need the full opening. */
function smallBoard(): CellValue[] {
  const board = emptyBoard();
  for (const index of [indexOf(0, 0), indexOf(0, 1), indexOf(1, 0), indexOf(1, 1)]) {
    board[index] = BLACK;
  }
  for (const index of [indexOf(10, 10), indexOf(10, 11), indexOf(11, 10), indexOf(11, 11)]) {
    board[index] = WHITE;
  }
  return board;
}

/** Independent two-ply reference value for one root move. */
function depth2MoveScore(state: GameState, move: Move): number {
  const perspective = state.turn;
  const child = applyMove(state, move);
  if (child.status === "finished") return terminalScore(child, perspective) ?? 0;
  let worst = Number.POSITIVE_INFINITY;
  for (const reply of getLegalMoves(child)) {
    const grandchild = applyMove(child, reply);
    worst = Math.min(worst, evaluatePosition(grandchild, perspective));
  }
  return worst;
}

async function playMatch(
  blackId: AgentId,
  whiteId: AgentId,
  seed: number,
  initial: GameState = createInitialState(),
  maxPlies = Number.POSITIVE_INFINITY,
): Promise<{ state: GameState; moves: Move[] }> {
  let state = initial;
  const moves: Move[] = [];

  while (state.status === "playing" && moves.length < maxPlies) {
    const player = state.turn;
    const agent = getAgent(player === "A" ? blackId : whiteId);
    const request = makeRequest(state);
    const context = createAgentContext({
      seed,
      ply: moves.length,
      turn: player,
      round: state.round,
    });
    const move = await agent.chooseMove(request, context);
    expect(request.legalMoves).toContainEqual(move);
    moves.push(move);
    state = applyMove(state, move);
    expect(moves.length).toBeLessThanOrEqual(512);
  }
  return { state, moves };
}

describe("agent catalogue and RNG", () => {
  it("registers the four handcrafted difficulty levels", () => {
    expect(AGENT_LIST.map((agent) => agent.id)).toEqual([
      "drift",
      "sage",
      "oracle",
      "oracle-hard",
    ]);
    expect(AGENT_LIST.map((agent) => agent.name)).toEqual([
      "Drift",
      "Starter",
      "Sage",
      "Oracle",
    ]);
    expect(AGENT_LIST.map((agent) => agent.tier)).toEqual([
      "Piece of cake",
      "Easy",
      "Fine",
      "Hard",
    ]);
    for (const agent of AGENT_LIST) {
      expect(getAgent(agent.id)).toBe(agent);
      expect(getAgentDescriptor(agent.id)?.name).toBe(agent.name);
      expect(agent.how.length).toBeGreaterThan(20);
    }
    expect(() => getAgent("not-a-real-agent")).toThrow(/Unknown agent/);
    expect(SAGE_DEPTH).toBe(2);
    expect(ORACLE_DEPTH).toBe(4);
    expect(ORACLE_BEAM_WIDTH).toBeGreaterThan(1);
    expect(ORACLE_BRANCH_WIDTH).toBeGreaterThan(1);
    expect(ORACLE_HARD_MAX_DEPTH).toBeGreaterThan(ORACLE_DEPTH);
    expect(ORACLE_HARD_BEAM_WIDTH).toBeGreaterThan(1);
    expect(ORACLE_HARD_BRANCH_WIDTH).toBeGreaterThan(1);
  });

  it("produces a stable, bounded random sequence", () => {
    const first = createRng(0x12345678);
    const second = createRng(0x12345678);
    for (let index = 0; index < 100; index += 1) {
      const value = first();
      expect(value).toBe(second());
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
    expect(hashSeed("abc", 1)).toBe(hashSeed("abc", 1));
    expect(hashSeed("abc", 1)).not.toBe(hashSeed("abc", 2));
  });
});

describe("static evaluation", () => {
  it("is zero-sum between the two players on settled boards", () => {
    const rng = rngFor();
    for (let sample = 0; sample < 20; sample += 1) {
      const board = Array.from({ length: CELL_COUNT }, () => {
        const roll = rng();
        return (roll < 0.56 ? EMPTY : roll < 0.74 ? BLACK : roll < 0.92 ? WHITE : CANCER) as CellValue;
      });
      const forA = evaluateSettledBoard(board, "A");
      const forB = evaluateSettledBoard(board, "B");
      expect(forA).toBeCloseTo(-forB, 10);
    }
  });

  it("values a material advantage positively and cancer negatively", () => {
    const oneBlack = emptyBoard();
    oneBlack[indexOf(6, 6)] = BLACK;
    expect(evaluateSettledBoard(oneBlack, "A")).toBeGreaterThan(0);
    expect(evaluateSettledBoard(oneBlack, "B")).toBeLessThan(0);

    const withCancer = oneBlack.slice() as CellValue[];
    withCancer[indexOf(5, 5)] = CANCER;
    expect(evaluateSettledBoard(withCancer, "A")).toBeLessThan(
      evaluateSettledBoard(oneBlack, "A"),
    );
  });

  it("scores terminal positions far beyond any static score", () => {
    expect(scoreResult({ winner: "A", reason: "extinction" }, "A")).toBeGreaterThan(1e8);
    expect(scoreResult({ winner: "A", reason: "extinction" }, "B")).toBeLessThan(-1e8);
    expect(scoreResult({ winner: "draw", reason: "round-limit" }, "A")).toBe(0);

    const finished: GameState = {
      ...createInitialState(),
      status: "finished",
      result: { winner: "B", reason: "no-legal-move" },
    };
    expect(terminalScore(finished, "B")).toBeGreaterThan(1e8);
    expect(terminalScore(finished, "A")).toBeLessThan(-1e8);
    expect(terminalScore(createInitialState(), "A")).toBeNull();
    expect(evaluatePosition(finished, "B")).toBeGreaterThan(1e8);
  });
});

describe("built-in agents", () => {
  it("each returns a legal move and leaves the supplied snapshot untouched", async () => {
    for (const descriptor of AGENT_LIST) {
      const state = playingState(smallBoard());
      const request = makeRequest(state);
      const originalBoard = state.board.slice();
      const originalMoves = request.legalMoves.map((move) => ({ ...move }));
      const move = await descriptor.chooseMove(request, makeContext());
      expect(request.legalMoves).toContainEqual(move);
      expect(state.board).toEqual(originalBoard);
      expect(request.legalMoves).toEqual(originalMoves);
      expect(state.status).toBe("playing");
    }
  });

  it("Drift samples the supplied legal moves rather than inventing one", async () => {
    const state = createInitialState();
    const request = makeRequest(state);
    const first = await getAgent("drift").chooseMove(request, {
      rng: () => 0,
    });
    const last = await getAgent("drift").chooseMove(request, {
      rng: () => 0.999999,
    });
    expect(first).toEqual(request.legalMoves[0]);
    expect(last).toEqual(request.legalMoves.at(-1));
  });

  it("Starter's depth-two search accounts for the opponent's best reply", async () => {
    const state = playingState(smallBoard());
    const request = makeRequest(state);
    const move = await getAgent("sage").chooseMove(request, makeContext(5));

    const scores = request.legalMoves.map((candidate) => depth2MoveScore(state, candidate));
    const best = Math.max(...scores);
    expect(depth2MoveScore(state, move)).toBeCloseTo(best, 9);
  });

  it("Starter, Sage, and Oracle take an immediate winning move", async () => {
    const state = playingState(sealedBoard(), "A", 0);
    const request = makeRequest(state);
    for (const id of ["sage", "oracle", "oracle-hard"]) {
      const move = await getAgent(id).chooseMove(request, makeContext(9));
      const next = applyMove(state, move);
      expect(next.result).toEqual({ winner: "A", reason: "no-legal-move" });
    }
  });

  it("replays identically with the same seed and position", async () => {
    const state = playingState(smallBoard());
    const request = makeRequest(state);
    for (const id of ["sage", "oracle", "oracle-hard"]) {
      const left = getAgent(id);
      const right = getAgent(id);
      const a = await left.chooseMove(request, makeContext(1234));
      const b = await right.chooseMove(request, makeContext(1234));
      expect(a).toEqual(b);
    }
  });

  it("honours an already-aborted signal", async () => {
    const controller = new AbortController();
    controller.abort();
    const request = makeRequest(createInitialState());
    for (const descriptor of AGENT_LIST) {
      await expect(
        descriptor.chooseMove(request, makeContext(3, controller.signal)),
      ).rejects.toMatchObject({ name: "AbortError" });
    }
  });

  it("refuses to act for a finished match or with no legal moves", async () => {
    const request = makeRequest(createInitialState());
    for (const descriptor of AGENT_LIST) {
      await expect(
        descriptor.chooseMove({ state: request.state, legalMoves: [] }, makeContext()),
      ).rejects.toThrow(/no legal moves/);
      await expect(
        descriptor.chooseMove(
          {
            state: {
              ...request.state,
              status: "finished",
              result: { winner: "draw", reason: "round-limit" },
            },
            legalMoves: request.legalMoves,
          },
          makeContext(),
        ),
      ).rejects.toThrow(/finished/);
    }
  });
});

describe("agent matches", () => {
  it("alternates Sage and Starter through legal moves without mutating the position", async () => {
    const initial = playingState(smallBoard());
    const { state, moves } = await playMatch("oracle", "sage", 41, initial, 8);
    expect(moves).toHaveLength(8);
    expect(state.status).toBe("playing");
    expect(initial.board).toEqual(smallBoard());
  });

  it("replays a Drift vs Starter sequence deterministically from its seed", async () => {
    const initial = playingState(smallBoard());
    const first = await playMatch("drift", "sage", 21, initial, 12);
    const second = await playMatch("drift", "sage", 21, initial, 12);
    expect(first.moves.length).toBeGreaterThan(0);
    expect(first.moves.length).toBeLessThanOrEqual(12);
    expect(first.state.status).toBe("finished");
    expect(second.moves).toEqual(first.moves);
    expect(second.state.result).toEqual(first.state.result);
  });
});
