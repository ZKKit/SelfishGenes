import { applyMove, type GameState, type Move } from "../engine";
import {
  MODEL_ACTION_COUNT,
  legalModelActions,
  type ModelAction,
} from "./modelEncoding";

/** Network evaluation of one position. Value is from the side-to-move's view. */
export interface NeuralEvaluation {
  readonly value: number;
  /** Full 1800-action prior vector; only legal actions are read. */
  readonly priors: Float32Array;
}

export type NeuralEvaluator = (
  state: GameState,
  signal?: AbortSignal,
) => Promise<NeuralEvaluation>;

export interface NeuralMctsOptions {
  readonly simulations: number;
  readonly cPuct?: number;
  readonly signal?: AbortSignal;
}

export interface NeuralMctsResult {
  readonly root: NeuralNode;
  readonly simulationsRun: number;
}

/**
 * A search node. Edge stats live in the parent and are always from that
 * parent's side-to-move perspective; backup negates once per edge.
 */
export class NeuralNode {
  readonly state: GameState;
  actions: number[] | null = null;
  moves: Move[] | null = null;
  priors: number[] | null = null;
  visits: number[] = [];
  valueSums: number[] = [];
  children: Array<NeuralNode | null> = [];
  expanded = false;
  terminalValue: number | null = null;

  constructor(state: GameState) {
    this.state = state;
  }
}

export function terminalValueForSideToMove(state: GameState): number {
  if (state.status !== "finished" || state.result === null) {
    throw new Error("Terminal value requires a finished state.");
  }
  if (state.result.winner === "draw") return 0;
  return state.result.winner === state.turn ? 1 : -1;
}

function expandNode(
  node: NeuralNode,
  legal: readonly ModelAction[],
  rawPriors: Float32Array,
): void {
  if (legal.length === 0) {
    throw new Error("Cannot expand a non-terminal position with no legal moves.");
  }
  const priors = legal.map(({ action }) => Math.max(rawPriors[action] ?? 0, 0));
  const total = priors.reduce((sum, value) => sum + value, 0);
  const normalized =
    Number.isFinite(total) && total > 0
      ? priors.map((value) => value / total)
      : priors.map(() => 1 / legal.length);

  node.actions = legal.map(({ action }) => action);
  node.moves = legal.map(({ move }) => move);
  node.priors = normalized;
  node.visits = new Array<number>(legal.length).fill(0);
  node.valueSums = new Array<number>(legal.length).fill(0);
  node.children = new Array<NeuralNode | null>(legal.length).fill(null);
  node.expanded = true;
}

function selectBestEdge(node: NeuralNode, cPuct: number): number {
  const visits = node.visits;
  const values = node.valueSums;
  const priors = node.priors;
  if (priors === null) throw new Error("Cannot select an edge on an unexpanded node.");
  let totalVisits = 0;
  for (let index = 0; index < visits.length; index += 1) totalVisits += visits[index] ?? 0;
  const sqrtTotal = Math.sqrt(Math.max(totalVisits, 1));

  let bestScore = -Infinity;
  let bestIndex = 0;
  for (let index = 0; index < visits.length; index += 1) {
    const count = visits[index] ?? 0;
    const mean = count > 0 ? (values[index] ?? 0) / count : 0;
    const exploration = (cPuct * (priors[index] ?? 0) * sqrtTotal) / (1 + count);
    const score = mean + exploration;
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  }
  return bestIndex;
}

async function runSimulation(
  root: NeuralNode,
  evaluator: NeuralEvaluator,
  cPuct: number,
  signal?: AbortSignal,
): Promise<void> {
  let node = root;
  const path: Array<{ parent: NeuralNode; index: number }> = [];

  while (node.expanded && node.state.status !== "finished") {
    const index = selectBestEdge(node, cPuct);
    path.push({ parent: node, index });
    const moves = node.moves;
    if (moves === null) throw new Error("Expanded node has no moves.");
    const move = moves[index];
    if (!move) throw new Error("Selected edge has no move.");
    let child = node.children[index] ?? null;
    if (child === null) {
      child = new NeuralNode(applyMove(node.state, move));
      node.children[index] = child;
    }
    node = child;
  }

  let value: number;
  if (node.state.status === "finished") {
    node.terminalValue ??= terminalValueForSideToMove(node.state);
    value = node.terminalValue;
  } else if (!node.expanded) {
    const evaluation = await evaluator(node.state, signal);
    signal?.throwIfAborted();
    expandNode(node, legalModelActions(node.state), evaluation.priors);
    value = evaluation.value;
    node.terminalValue = null;
  } else {
    value = 0;
  }

  let backed = value;
  for (let depth = path.length - 1; depth >= 0; depth -= 1) {
    const edge = path[depth];
    if (!edge) continue;
    backed = -backed;
    const { parent, index } = edge;
    parent.visits[index] = (parent.visits[index] ?? 0) + 1;
    parent.valueSums[index] = (parent.valueSums[index] ?? 0) + backed;
  }
}

/**
 * Sequential PUCT MCTS using the asynchronous neural evaluator. The root is
 * evaluated and expanded up-front; each simulation then reaches one new leaf
 * (or terminal position), expands it with one network call, and backs up.
 */
export async function searchNeuralMcts(
  rootState: GameState,
  evaluator: NeuralEvaluator,
  options: NeuralMctsOptions,
): Promise<NeuralMctsResult> {
  const cPuct = options.cPuct ?? 2;
  const root = new NeuralNode(rootState);
  if (rootState.status === "finished") {
    root.terminalValue = terminalValueForSideToMove(rootState);
    return { root, simulationsRun: 0 };
  }

  options.signal?.throwIfAborted();
  const rootEvaluation = await evaluator(rootState, options.signal);
  options.signal?.throwIfAborted();
  expandNode(root, legalModelActions(rootState), rootEvaluation.priors);

  let simulationsRun = 0;
  for (let simulation = 0; simulation < options.simulations; simulation += 1) {
    options.signal?.throwIfAborted();
    await runSimulation(root, evaluator, cPuct, options.signal);
    options.signal?.throwIfAborted();
    simulationsRun += 1;
  }
  return { root, simulationsRun };
}

/** Visit-count distribution over all 1800 actions (zeros on illegal moves). */
export function rootVisitPolicy(root: NeuralNode): Float32Array {
  const policy = new Float32Array(MODEL_ACTION_COUNT);
  if (!root.expanded || root.actions === null) return policy;
  let total = 0;
  for (const count of root.visits) total += count;
  if (total <= 0) return policy;
  for (let index = 0; index < root.actions.length; index += 1) {
    const action = root.actions[index];
    if (action === undefined) continue;
    policy[action] = (root.visits[index] ?? 0) / total;
  }
  return policy;
}

/**
 * Choose a root action from visit counts. temperature 0 is deterministic,
 * preferring higher visits and using the prior only for exact ties.
 */
export function selectModelAction(
  root: NeuralNode,
  temperature = 0,
  rng: () => number = Math.random,
): ModelAction | null {
  if (!root.expanded || root.actions === null || root.moves === null || root.priors === null) {
    return null;
  }
  const primitives = root.actions.map((action, index) => ({
    action,
    move: root.moves![index] as Move,
    visits: root.visits[index] ?? 0,
    prior: root.priors![index] ?? 0,
  }));
  const total = primitives.reduce((sum, item) => sum + item.visits, 0);
  if (total <= 0) {
    let best = primitives[0] ?? null;
    for (const item of primitives) {
      if (best === null || item.prior > best.prior) best = item;
    }
    return best ? { action: best.action, move: best.move } : null;
  }
  if (temperature <= 1e-8) {
    let best = primitives[0] as (typeof primitives)[number];
    let bestScore = best.visits + 1e-9 * best.prior;
    for (let index = 1; index < primitives.length; index += 1) {
      const item = primitives[index];
      if (!item) continue;
      const score = item.visits + 1e-9 * item.prior;
      if (score > bestScore) {
        best = item;
        bestScore = score;
      }
    }
    return { action: best.action, move: best.move };
  }
  const weights = primitives.map((item) => item.visits ** (1 / temperature));
  const weightSum = weights.reduce((sum, value) => sum + value, 0);
  const priorSum = primitives.reduce((sum, item) => sum + item.prior, 0);
  const normalized =
    Number.isFinite(weightSum) && weightSum > 0
      ? weights.map((value) => value / weightSum)
      : primitives.map((item) => item.prior / (priorSum > 0 ? priorSum : 1));
  let sample = rng();
  let chosen = primitives[primitives.length - 1];
  for (let index = 0; index < primitives.length; index += 1) {
    sample -= normalized[index] ?? 0;
    if (sample <= 0) {
      chosen = primitives[index];
      break;
    }
  }
  return chosen ? { action: chosen.action, move: chosen.move } : null;
}
