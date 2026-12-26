import {
  EMPTY,
  MAX_ROUNDS,
  WHITE,
  applyMove,
  applyMoveBeforeLife,
  completeLifeUpdate,
  countBoard,
  createInitialState,
  diffBoards,
  encodeBoard,
  type CellValue,
  type GameResult,
  type GameState,
  type LifeDiff,
  type Move,
  type Player,
} from "../engine";
import { getAgentDescriptor, type AgentId } from "../ai";

export const MODES = ["hvh", "hvc", "cvc"] as const;
export type GameMode = (typeof MODES)[number];

export const TEMPOS = ["relaxed", "steady", "brisk", "blitz"] as const;
export type Tempo = (typeof TEMPOS)[number];

export interface MatchConfig {
  readonly mode: GameMode;
  /** Which colour the human plays in Human vs Computer. */
  readonly humanSide: Player;
  /** Computer opponent in Human vs Computer. */
  readonly computerAgent: AgentId;
  /** Black (A) player in Computer vs Computer. */
  readonly blackAgent: AgentId;
  /** White (B) player in Computer vs Computer. */
  readonly whiteAgent: AgentId;
  /** Pacing for Computer vs Computer only. */
  readonly tempo: Tempo;
}

export const DEFAULT_MATCH_CONFIG: MatchConfig = {
  mode: "hvh",
  humanSide: "A",
  computerAgent: "sage",
  blackAgent: "sage",
  whiteAgent: "sage",
  tempo: "steady",
};

export const TEMPO_DELAY_MS: Record<Tempo, number> = {
  relaxed: 1300,
  steady: 700,
  brisk: 300,
  blitz: 90,
};

export const AI_THINKING_DELAY_MS = 420;

export interface HumanActor {
  readonly kind: "human";
  readonly player: Player;
  readonly label: string;
}

export interface ComputerActor {
  readonly kind: "computer";
  readonly player: Player;
  readonly agentId: AgentId;
  readonly label: string;
}

export type Actor = HumanActor | ComputerActor;

/** Resolve who is responsible for the given side under a match configuration. */
export function actorFor(config: MatchConfig, player: Player): Actor {
  if (config.mode === "hvh") {
    return { kind: "human", player, label: "Human" };
  }
  if (config.mode === "hvc") {
    if (player === config.humanSide) {
      return { kind: "human", player, label: "You" };
    }
    const descriptor = getAgentDescriptor(config.computerAgent);
    return {
      kind: "computer",
      player,
      agentId: config.computerAgent,
      label: descriptor?.name ?? config.computerAgent,
    };
  }
  const agentId = player === "A" ? config.blackAgent : config.whiteAgent;
  const descriptor = getAgentDescriptor(agentId);
  return {
    kind: "computer",
    player,
    agentId,
    label: descriptor?.name ?? agentId,
  };
}

export function actorForTurn(config: MatchConfig, state: GameState): Actor {
  return actorFor(config, state.turn);
}

export interface HistoryEntry {
  /** 1-based move number within the match. */
  readonly ply: number;
  /** 1-based round during which the move was made. */
  readonly round: number;
  readonly player: Player;
  readonly actorLabel: string;
  readonly actorKind: "human" | "computer";
  readonly move: Move;
  /** Present for a completed B move after both players acknowledge Life. */
  readonly evolution: LifeDiff | null;
  /** Present only when this move ended the match. */
  readonly result: GameResult | null;
}

export interface Match {
  readonly config: MatchConfig;
  readonly seed: number;
  readonly game: GameState;
  readonly history: readonly HistoryEntry[];
  /**
   * Non-null from White's move until both players acknowledge. While pending,
   * game is the board after White's move and before the Life update.
   */
  readonly pendingLife: LifeAcknowledgements | null;
}

export interface LifeAcknowledgements {
  readonly A: boolean;
  readonly B: boolean;
}

export function randomSeed(): number {
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    return crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;
  }
  return Math.floor(Math.random() * 0x1_0000_0000) >>> 0;
}

/** Start a standard fresh match from the opening position. */
export function createInitialMatch(config: MatchConfig, seed?: number): Match {
  return {
    config: { ...config },
    seed: seed ?? randomSeed(),
    game: createInitialState(),
    history: [],
    pendingLife: null,
  };
}

/**
 * Commit one legal move to a match and append its annotated history entry.
 * The previous Match and GameState values are never mutated.
 */
export function playMatchMove(match: Match, move: Move): Match {
  if (match.pendingLife) {
    throw new Error("Resolve the pending Life update before playing another move.");
  }
  const before = match.game;
  const actor = actorForTurn(match.config, before);
  const isWhiteMove = before.turn === "B";
  const after = isWhiteMove
    ? applyMoveBeforeLife(before, move)
    : applyMove(before, move);
  const entry: HistoryEntry = {
    ply: match.history.length + 1,
    round: before.round + 1,
    player: before.turn,
    actorLabel: actor.label,
    actorKind: actor.kind,
    move: { from: move.from, to: move.to },
    evolution: null,
    result: isWhiteMove ? null : after.result,
  };
  return {
    ...match,
    game: after,
    history: [...match.history, entry],
    pendingLife: isWhiteMove ? { A: false, B: false } : null,
  };
}

/**
 * Acknowledge the pending Life update for one player. Once both have
 * acknowledged, the Life update runs, the round counter advances, and the
 * White entry receives its evolution/result annotations.
 */
export function acknowledgeLife(match: Match, player: Player): Match {
  if (!match.pendingLife) {
    throw new Error("There is no pending Life update to acknowledge.");
  }
  if (match.pendingLife[player]) return match;

  const acknowledged: LifeAcknowledgements = {
    ...match.pendingLife,
    [player]: true,
  };
  if (!acknowledged.A || !acknowledged.B) {
    return { ...match, pendingLife: acknowledged };
  }
  return completePendingLife(match, acknowledged);
}

function completePendingLife(
  match: Match,
  acknowledged: LifeAcknowledgements,
): Match {
  const lastIndex = match.history.length - 1;
  const last = match.history[lastIndex];
  if (!last || last.player !== "B") {
    throw new Error("A pending Life update must follow a White move.");
  }
  const after = completeLifeUpdate(match.game);
  // Keep the historical Life summary measured from just before White's move,
  // when the pending position is compared with the settled board.
  const beforeBoard = match.game.board.slice() as CellValue[];
  beforeBoard[last.move.from] = WHITE;
  beforeBoard[last.move.to] = EMPTY;
  const updated: HistoryEntry = {
    ...last,
    evolution: diffBoards(beforeBoard, after.board),
    result: after.result,
  };
  return {
    ...match,
    game: after,
    history: [...match.history.slice(0, -1), updated],
    pendingLife: acknowledged.A && acknowledged.B ? null : acknowledged,
  };
}

/**
 * Rebuild every board snapshot from the opening position and the move history.
 * Index k is the position after the first k moves; index 0 is the untouched
 * opening position and index history.length equals the live final state.
 */
export function buildMatchTimeline(history: readonly HistoryEntry[]): GameState[] {
  const initial = createInitialState();
  const states: GameState[] = [initial];
  let state = initial;
  for (const entry of history) {
    state = applyMove(state, entry.move);
    states.push(state);
  }
  return states;
}

/**
 * Snapshot each White move immediately after the move and before Life.
 * The returned map is keyed by the White move's 1-based ply. Completed
 * snapshots come from replaying the history; the current pending move also
 * matches match.game while acknowledgements are outstanding.
 */
export function buildBeforeLifeSnapshots(
  history: readonly HistoryEntry[],
): ReadonlyMap<number, GameState> {
  const snapshots = new Map<number, GameState>();
  let state = createInitialState();
  for (const entry of history) {
    if (entry.player === "B") {
      const beforeLife = applyMoveBeforeLife(state, entry.move);
      snapshots.set(entry.ply, beforeLife);
      state = completeLifeUpdate(beforeLife);
    } else {
      state = applyMove(state, entry.move);
    }
  }
  return snapshots;
}

/** The 1-based round shown in the interface, including after the match ends. */
export function displayRound(game: GameState): number {
  if (game.status === "playing") return Math.min(MAX_ROUNDS, game.round + 1);
  return Math.max(1, game.round);
}

export function progressPercent(game: GameState): number {
  return Math.min(100, Math.max(0, (game.round / MAX_ROUNDS) * 100));
}

export interface ResultCopy {
  readonly eyebrow: string;
  readonly headline: string;
  readonly detail: string;
  readonly tone: "black" | "white" | "draw";
}

export function resultCopy(result: GameResult): ResultCopy {
  if (result.winner === "draw") {
    if (result.reason === "extinction") {
      return {
        eyebrow: "Mutual extinction",
        headline: "Both gene pools vanish.",
        detail: "The last Black and White cells perished in the same Life update. Neither player wins.",
        tone: "draw",
      };
    }
    return {
      eyebrow: "Round limit reached",
      headline: "The game ends in a draw.",
      detail: `${MAX_ROUNDS} rounds have been completed. Both gene pools are still alive, so neither player wins.`,
      tone: "draw",
    };
  }

  const winner = result.winner === "A" ? "Black" : "White";
  const loser = result.winner === "A" ? "White" : "Black";
  const tone = result.winner === "A" ? "black" : "white";

  if (result.reason === "extinction") {
    return {
      eyebrow: "Victory by survival",
      headline: `${winner} prevails.`,
      detail: `Every ${loser} cell perished in the Life update. ${winner} still has living cells on the board.`,
      tone,
    };
  }
  return {
    eyebrow: "Victory by immobilisation",
    headline: `${winner} prevails.`,
    detail: `${loser} had no legal move when it was time to act.`,
    tone,
  };
}

export interface MatchRecord {
  readonly format: "selfishgenes-record-v1";
  readonly engine: "selfishgenes-engine-v1";
  readonly seed: number;
  readonly config: MatchConfig;
  readonly result: GameResult | null;
  readonly completedRounds: number;
  readonly populations: ReturnType<typeof countBoard>;
  readonly finalBoard: string;
  readonly history: readonly HistoryEntry[];
  readonly pendingLife: LifeAcknowledgements | null;
}

/**
 * A self-contained, JSON-safe record of a match. It is suitable as a download
 * for study and as the first step toward a supervised-learning dataset.
 */
export function serializeMatchRecord(match: Match): MatchRecord {
  return {
    format: "selfishgenes-record-v1",
    engine: "selfishgenes-engine-v1",
    seed: match.seed,
    config: { ...match.config },
    result: match.game.result,
    completedRounds: match.game.round,
    populations: countBoard(match.game.board),
    finalBoard: encodeBoard(match.game.board),
    history: match.history,
    pendingLife: match.pendingLife ? { ...match.pendingLife } : null,
  };
}
