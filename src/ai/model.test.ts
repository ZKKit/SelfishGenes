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
  type CellValue,
  type GameState,
  type Move,
} from "../engine";
import {
  AGENT_LIST,
  MODEL_ACTION_COUNT,
  MODEL_DIRECTIONS,
  PLAYABLE_AGENTS,
  encodeModelInput,
  getAgentDescriptor,
  legalModelActions,
  maskedSoftmax,
  modelActionFromMove,
  modelMoveFromAction,
  rootVisitPolicy,
  searchNeuralMcts,
  selectModelAction,
  terminalValueForSideToMove,
  type NeuralEvaluation,
  type NeuralEvaluator,
} from "./index";

function uniformEvaluator(value = 0): NeuralEvaluator {
  return async (state: GameState): Promise<NeuralEvaluation> => {
    const priors = new Float32Array(MODEL_ACTION_COUNT);
    const actions = legalModelActions(state);
    for (const { action } of actions) priors[action] = 1 / actions.length;
    return { value, priors };
  };
}

function terminalTestPosition(): GameState {
  const board = new Array<CellValue>(CELL_COUNT).fill(CANCER);
  for (let index = 0; index < CELL_COUNT; index += 1) {
    if (Math.floor(index / BOARD_SIZE) >= 11) board[index] = WHITE;
  }
  board[indexOf(0, 1)] = BLACK;
  board[indexOf(0, 0)] = EMPTY;
  return {
    board,
    turn: "A",
    round: 0,
    status: "playing",
    result: null,
    lastMove: null,
  };
}

describe("model encoding", () => {
  it("maps legal moves onto the shared 1800-action layout", () => {
    expect(MODEL_ACTION_COUNT).toBe(1800);
    expect(MODEL_DIRECTIONS).toEqual([
      [-1, -1],
      [-1, 0],
      [-1, 1],
      [0, -1],
      [0, 1],
      [1, -1],
      [1, 0],
      [1, 1],
    ]);
    const state = createInitialState();
    const legal = legalModelActions(state);
    expect(legal).toHaveLength(78);
    expect(new Set(legal.map((item) => item.action)).size).toBe(78);
    for (const { action, move } of legal) {
      expect(modelMoveFromAction(action)).toEqual(move);
      expect(modelActionFromMove(move)).toBe(action);
    }
    // A2 -> B3 is the SE direction: 15 * 8 + 7.
    expect(modelActionFromMove({ from: indexOf(1, 0), to: indexOf(2, 1) })).toBe(
      indexOf(1, 0) * 8 + 7,
    );
    expect(modelMoveFromAction(indexOf(0, 0) * 8)).toBeNull();
    expect(modelMoveFromAction(-1)).toBeNull();
    expect(modelMoveFromAction(MODEL_ACTION_COUNT)).toBeNull();
  });

  it("encodes the side-to-move perspective and completed-round plane", () => {
    const state = createInitialState();
    const initial = encodeModelInput(state);
    expect(initial).toHaveLength(4 * CELL_COUNT);
    expect(initial.slice(0, CELL_COUNT).reduce((a, b) => a + b, 0)).toBe(16);
    expect(initial.slice(CELL_COUNT, 2 * CELL_COUNT).reduce((a, b) => a + b, 0)).toBe(20);
    expect(initial.slice(2 * CELL_COUNT, 3 * CELL_COUNT).reduce((a, b) => a + b, 0)).toBe(0);
    expect(initial.slice(3 * CELL_COUNT).every((value) => value === 0)).toBe(true);
    expect(initial[indexOf(1, 0)]).toBe(1);
    expect(initial[CELL_COUNT + indexOf(12, 0)]).toBe(1);

    const move = legalModelActions(state)[0]?.move as Move;
    const child = { ...applyMove(state, move), round: 7 };
    const next = encodeModelInput(child);
    expect(child.turn).toBe("B");
    expect(next[indexOf(12, 0)]).toBe(1);
    expect(next[CELL_COUNT + indexOf(1, 0)]).toBe(1);
    expect(
      next.slice(3 * CELL_COUNT).every((value) => Math.abs(value - 7 / 511) < 1e-6),
    ).toBe(true);
  });

  it("softmaxes only legal actions and ignores illegal logits", () => {
    const state = createInitialState();
    const actions = legalModelActions(state);
    const logits = new Float32Array(MODEL_ACTION_COUNT).fill(1000);
    logits[actions[0]?.action ?? 0] = 0;
    for (const { action } of actions.slice(1)) logits[action] = 0;
    const priors = maskedSoftmax(logits, actions);
    expect(priors[actions[0]?.action ?? 0]).toBeCloseTo(1 / actions.length, 6);
    for (let action = 0; action < MODEL_ACTION_COUNT; action += 1) {
      if (!actions.some((item) => item.action === action)) expect(priors[action]).toBe(0);
    }
    expect(priors.reduce((sum, value) => sum + value, 0)).toBeCloseTo(1, 5);
  });
});

describe("neural MCTS", () => {
  it("produces normalised visit policies over legal actions", async () => {
    const state = createInitialState();
    const first = await searchNeuralMcts(state, uniformEvaluator(), {
      simulations: 24,
      cPuct: 2,
    });
    const second = await searchNeuralMcts(state, uniformEvaluator(), {
      simulations: 24,
      cPuct: 2,
    });
    expect(first.simulationsRun).toBe(24);
    expect(first.root.visits.reduce((a, b) => a + b, 0)).toBe(24);
    expect(first.root.visits).toEqual(second.root.visits);
    const policy = rootVisitPolicy(first.root);
    expect(policy).toHaveLength(MODEL_ACTION_COUNT);
    expect(policy.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
    for (const { action } of legalModelActions(state)) {
      expect(policy[action]).toBeGreaterThanOrEqual(0);
    }
    const chosen = selectModelAction(first.root, 0);
    expect(chosen).not.toBeNull();
    expect(getLegalMoves(state)).toContainEqual(chosen?.move);
    expect(selectModelAction(first.root, 0)).toEqual(chosen);
  });

  it("backpropagates terminal values with the correct sign", async () => {
    const state = terminalTestPosition();
    expect(getLegalMoves(state)).toHaveLength(1);
    const search = await searchNeuralMcts(state, uniformEvaluator(), { simulations: 8 });
    expect(search.root.visits).toEqual([8]);
    expect(search.root.valueSums[0]! / 8).toBeCloseTo(1, 9);
    const child = search.root.children[0];
    expect(child?.state.status).toBe("finished");
    expect(child?.state.result).toEqual({ winner: "A", reason: "no-legal-move" });
    expect(child ? terminalValueForSideToMove(child.state) : 99).toBe(-1);
    expect(selectModelAction(search.root, 0)?.move).toEqual(getLegalMoves(state)[0]);
  });

  it("honours an aborted signal and recognises finished roots", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      searchNeuralMcts(createInitialState(), uniformEvaluator(), {
        simulations: 4,
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ name: "AbortError" });

    const finishedState: GameState = {
      ...createInitialState(),
      status: "finished",
      turn: "B",
      result: { winner: "A", reason: "no-legal-move" },
    };
    const result = await searchNeuralMcts(finishedState, uniformEvaluator(), {
      simulations: 4,
    });
    expect(result.simulationsRun).toBe(0);
    expect(result.root.terminalValue).toBe(-1);
    expect(selectModelAction(result.root)).toBeNull();
  });

  it("exposes the trained 15×15 Lineage level in the playable agent catalogue", () => {
    expect(AGENT_LIST.map((agent) => agent.id)).toEqual([
      "drift",
      "sage",
      "oracle",
      "oracle-hard",
    ]);
    expect(PLAYABLE_AGENTS.map((agent) => agent.id)).toEqual([
      "drift",
      "sage",
      "oracle",
      "oracle-hard",
      "lineage",
    ]);
    expect(getAgentDescriptor("lineage")).toMatchObject({
      name: "Lineage",
      tier: "Trained",
    });
  });
});
