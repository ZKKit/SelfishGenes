import {
  applyMove,
  getLegalMoves,
  type GameState,
  type Move,
  type Player,
} from "../engine";
import { evaluatePosition, terminalScore } from "./evaluate";
import { createRng, hashSeed } from "./rng";
import { lineage } from "./lineageAgent";
import type {
  Agent,
  AgentContext,
  AgentDescriptor,
  AgentId,
  AgentRequest,
  BuiltinAgentId,
} from "./types";

const EPSILON = 1e-9;
const YIELD_INTERVAL_MS = 12;
/**
 * Legacy constant names stay stable for the Python parity fixtures:
 * SAGE_DEPTH is Starter's depth, and ORACLE_* are Sage's old selective search.
 */
export const SAGE_DEPTH = 2;
export const ORACLE_DEPTH = 4;
/** Oracle ranks every root move, then searches its strongest candidates. */
export const ORACLE_BEAM_WIDTH = 48;
/** At deeper Oracle nodes, only the best-ordered continuations are recursed. */
export const ORACLE_BRANCH_WIDTH = 4;
/** New hardest handcrafted Oracle: iterative deepening through even plies. */
export const ORACLE_HARD_MAX_DEPTH = 6;
export const ORACLE_HARD_BEAM_WIDTH = 48;
export const ORACLE_HARD_BRANCH_WIDTH = 4;

function assertRequest(request: AgentRequest): void {
  if (request.state.status !== "playing") {
    throw new Error("An agent cannot move in a finished match.");
  }
  if (request.legalMoves.length === 0) {
    throw new Error("An agent was asked to move with no legal moves.");
  }
}

function assertNotAborted(signal: AbortSignal | undefined): void {
  signal?.throwIfAborted();
}

/** Yield cooperatively so a browser can paint and deliver an abort. */
function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

/**
 * Check for cancellation on every iteration, but hand control back to the
 * browser only after a slice of real work. Yielding on every candidate would
 * let timer clamping dominate the search time.
 */
function createYieldGate(): (signal: AbortSignal | undefined) => Promise<void> {
  let lastYield = performance.now();
  return async (signal) => {
    assertNotAborted(signal);
    if (performance.now() - lastYield < YIELD_INTERVAL_MS) return;
    await yieldToEventLoop();
    lastYield = performance.now();
    assertNotAborted(signal);
  };
}

function chooseRandom<T>(items: readonly T[], rng: () => number): T {
  const picked = items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
  if (picked === undefined) throw new Error("Cannot choose from an empty collection.");
  return picked;
}

/** Easy: a uniformly random legal move. Useful as a sparring partner and baseline. */
async function chooseDrift(
  request: AgentRequest,
  context: AgentContext,
): Promise<Move> {
  assertRequest(request);
  assertNotAborted(context.signal);
  return chooseRandom(request.legalMoves, context.rng);
}

interface RootCandidate {
  readonly move: Move;
  readonly child: GameState;
  readonly order: number;
}

/**
 * Depth-limited negamax with alpha-beta pruning. Scores are always from the
 * side-to-move's perspective; negating the child's result flips that view.
 * Static evaluation orders children so the principal move is tried first.
 */
async function searchValue(
  state: GameState,
  depth: number,
  alpha: number,
  beta: number,
  branchWidth: number | null,
  maybeYield: (signal: AbortSignal | undefined) => Promise<void>,
  signal: AbortSignal | undefined,
): Promise<number> {
  await maybeYield(signal);
  const terminal = terminalScore(state, state.turn);
  if (terminal !== null) return terminal;
  if (depth <= 0) return evaluatePosition(state, state.turn);

  const moves = getLegalMoves(state);
  if (moves.length === 0) {
    throw new Error("Non-terminal position has no legal moves.");
  }
  const children = moves.map((move) => {
    const child = applyMove(state, move);
    return { child, order: evaluatePosition(child, state.turn) };
  });
  children.sort((left, right) => right.order - left.order);
  const ordered =
    branchWidth !== null && depth > 1
      ? children.slice(0, branchWidth)
      : children;

  let best = Number.NEGATIVE_INFINITY;
  for (const { child, order } of ordered) {
    // At depth one, the ordering score is already the exact static leaf score.
    const value =
      depth === 1
        ? order
        : -await searchValue(
            child,
            depth - 1,
            -beta,
            -alpha,
            branchWidth,
            maybeYield,
            signal,
          );
    if (value > best) best = value;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

/**
 * Root alpha-beta search. Search windows are reused only for strict
 * improvements, so a fail-low bound can never be mistaken for a tied best move.
 * Oracle applies the historical root beam after ordering by Sage's one-ply score.
 */
async function chooseBySearch(
  request: AgentRequest,
  context: AgentContext,
  depth: number,
  beamWidth: number | null,
  branchWidth: number | null,
): Promise<Move> {
  assertRequest(request);
  assertNotAborted(context.signal);
  if (request.legalMoves.length === 1) return request.legalMoves[0] as Move;

  const root = request.state.turn;
  const maybeYield = createYieldGate();
  const ranked: RootCandidate[] = [];

  for (const move of request.legalMoves) {
    const child = applyMove(request.state, move);
    // An immediate win is already optimal; no deeper search can improve it.
    if (child.status === "finished" && (terminalScore(child, root) ?? 0) > 0) {
      return move;
    }
    ranked.push({ move, child, order: evaluatePosition(child, root) });
    await maybeYield(context.signal);
  }

  ranked.sort((left, right) => right.order - left.order);
  const candidates = beamWidth === null ? ranked : ranked.slice(0, beamWidth);
  let bestScore = Number.NEGATIVE_INFINITY;
  let best: Move[] = [];
  let alpha = Number.NEGATIVE_INFINITY;

  for (const candidate of candidates) {
    assertNotAborted(context.signal);
    const alreadyFinished = terminalScore(candidate.child, root);
    const score =
      alreadyFinished !== null
        ? alreadyFinished
        : -await searchValue(
            candidate.child,
            depth - 1,
            Number.NEGATIVE_INFINITY,
            -alpha,
            branchWidth,
            maybeYield,
            context.signal,
          );

    if (score > bestScore + EPSILON) {
      bestScore = score;
      best = [candidate.move];
      alpha = score;
    }
    await maybeYield(context.signal);
  }

  assertNotAborted(context.signal);
  return chooseRandom(best, context.rng);
}

/**
 * Starter (id "sage"): depth-2 minimax. Every legal move is considered, and
 * the opponent gets to choose their best reply before Starter commits.
 */
async function chooseSage(request: AgentRequest, context: AgentContext): Promise<Move> {
  return chooseBySearch(request, context, SAGE_DEPTH, null, null);
}

/**
 * Sage — Fine (id "oracle"): depth-4 alpha-beta search.
 *
 * Root moves are ordered by Sage's one-ply score and trimmed to the strongest
 * ORACLE_BEAM_WIDTH candidates. Each remaining candidate is searched four plies
 * deep with alpha-beta pruning: our move, the opponent's best reply, our best
 * continuation, and the opponent's best answer. Life updates come from the
 * engine, so the search sees exactly the rules that the board uses.
 */
async function chooseOracle(request: AgentRequest, context: AgentContext): Promise<Move> {
  return chooseBySearch(
    request,
    context,
    ORACLE_DEPTH,
    ORACLE_BEAM_WIDTH,
    ORACLE_BRANCH_WIDTH,
  );
}

/**
 * New hardest Oracle.
 *
 * The existing depth-four Oracle is strong, but it searches its 48 retained
 * root candidates with a fresh tree. This version deepens iteratively from two
 * to six plies and carries the previous iteration's root ranking into the next
 * one. That gives the narrower beam a much better chance of reaching the
 * principal line at depth six while refining those root candidates at each
 * depth.
 */
async function chooseOracleHard(request: AgentRequest, context: AgentContext): Promise<Move> {
  assertRequest(request);
  assertNotAborted(context.signal);
  if (request.legalMoves.length === 1) return request.legalMoves[0] as Move;

  const root = request.state.turn;
  const maybeYield = createYieldGate();
  const ranked: RootCandidate[] = [];
  for (const move of request.legalMoves) {
    const child = applyMove(request.state, move);
    if (child.status === "finished" && (terminalScore(child, root) ?? 0) > 0) {
      return move;
    }
    ranked.push({ move, child, order: evaluatePosition(child, root) });
    await maybeYield(context.signal);
  }
  ranked.sort((left, right) => right.order - left.order);
  const beam = ranked.slice(0, ORACLE_HARD_BEAM_WIDTH);
  let ordered = beam;
  let bestMoves = [ordered[0]?.move].filter((move): move is Move => move !== undefined);

  for (let depth = 2; depth <= ORACLE_HARD_MAX_DEPTH; depth += 2) {
    const scores = new Map<RootCandidate, number>();
    let bestScore = Number.NEGATIVE_INFINITY;
    let alpha = Number.NEGATIVE_INFINITY;
    let iterationBest: Move[] = [];

    for (const candidate of ordered) {
      assertNotAborted(context.signal);
      const finished = terminalScore(candidate.child, root);
      const score =
        finished !== null
          ? finished
          : -await searchValue(
              candidate.child,
              depth - 1,
              Number.NEGATIVE_INFINITY,
              -alpha,
              ORACLE_HARD_BRANCH_WIDTH,
              maybeYield,
              context.signal,
            );
      scores.set(candidate, score);
      if (score > bestScore + EPSILON) {
        bestScore = score;
        iterationBest = [candidate.move];
        alpha = score;
      }
      await maybeYield(context.signal);
    }

    bestMoves = iterationBest;
    ordered = [...ordered].sort(
      (left, right) =>
        (scores.get(right) ?? Number.NEGATIVE_INFINITY) -
          (scores.get(left) ?? Number.NEGATIVE_INFINITY) || left.order - right.order,
    );
  }

  assertNotAborted(context.signal);
  return chooseRandom(bestMoves, context.rng);
}

const drift: AgentDescriptor = {
  id: "drift",
  name: "Drift",
  tier: "Piece of cake",
  blurb: "Picks a random legal move. Unpredictable, occasionally brilliant.",
  how: "Drift samples uniformly from the legal moves using the match's deterministic RNG. It is the baseline for testing and a gentle first opponent.",
  chooseMove: chooseDrift,
};

const sage: AgentDescriptor = {
  id: "sage",
  name: "Starter",
  tier: "Easy",
  blurb: "Two-ply minimax. Material, mobility, and cancer exposure.",
  how: "Starter applies every legal move, then lets the opponent choose their best reply. It keeps the move with the best worst-case handcrafted score and searches two plies deep.",
  chooseMove: chooseSage,
};

const oracle: AgentDescriptor = {
  id: "oracle",
  name: "Sage",
  tier: "Fine",
  blurb: "Four-ply alpha-beta search. Assumes the opponent finds their best answer.",
  how: `Sage ranks every legal move with the handcrafted evaluation, keeps the strongest ${ORACLE_BEAM_WIDTH} candidates, and searches four plies deep with alpha-beta pruning. At deeper nodes it keeps the best ${ORACLE_BRANCH_WIDTH} ordered continuations so the search stays responsive. It stops at once on a forced win.`,
  chooseMove: chooseOracle,
};

const oracleHard: AgentDescriptor = {
  id: "oracle-hard",
  name: "Oracle",
  tier: "Hard",
  blurb: "Six-ply iterative-deepening search. Looks a full round further than Sage.",
  how: `Oracle deepens its alpha-beta search from two to ${ORACLE_HARD_MAX_DEPTH} plies, keeping the strongest ${ORACLE_HARD_BEAM_WIDTH} root candidates and the best ${ORACLE_HARD_BRANCH_WIDTH} ordered continuations at each deeper node. Each pass reorders those root candidates using the previous pass's scores, so the deepest search reaches stronger lines. It stops at once on a forced win.`,
  chooseMove: chooseOracleHard,
};

const DESCRIPTORS: Record<BuiltinAgentId | "lineage", AgentDescriptor> = {
  // Legacy ids are stable for saved records: sage=Starter, oracle=Sage,
  // oracle-hard=Oracle.
  drift,
  sage,
  oracle,
  "oracle-hard": oracleHard,
  lineage,
};

export const AGENT_LIST: readonly AgentDescriptor[] = [drift, sage, oracle, oracleHard];
/**
 * Agents exposed in the match selectors. The four handcrafted levels work
 * in Node and browser tests; Lineage is the 15×15 trained neural level loaded
 * in the browser from public/models/lineage.onnx.
 */
export const PLAYABLE_AGENTS: readonly AgentDescriptor[] = [...AGENT_LIST, lineage];

export function getAgent(id: AgentId): Agent {
  const agent = (DESCRIPTORS as Record<string, AgentDescriptor | undefined>)[id];
  if (!agent) throw new Error(`Unknown agent: ${id}`);
  return agent;
}

export function getAgentDescriptor(id: AgentId): AgentDescriptor | null {
  return (DESCRIPTORS as Record<string, AgentDescriptor | undefined>)[id] ?? null;
}

/**
 * Build a deterministic, position-specific context for an agent call.
 * The returned RNG is independent per ply, so replaying a match with the same
 * seed and moves produces the same choices for deterministic agents.
 */
export function createAgentContext(options: {
  seed: number;
  ply: number;
  turn: Player;
  round: number;
  signal?: AbortSignal;
}): AgentContext {
  const context: AgentContext = {
    rng: createRng(hashSeed(options.seed, options.ply, options.turn, options.round)),
  };
  if (options.signal) {
    return { ...context, signal: options.signal };
  }
  return context;
}
