import type { GameState, Move } from "../engine";

export const BUILTIN_AGENT_IDS = ["drift", "sage", "oracle", "oracle-hard"] as const;
export type BuiltinAgentId = (typeof BUILTIN_AGENT_IDS)[number];

/**
 * Agent identifiers are strings so a trained model adapter can be added to the
 * registry without changing the engine, the match controller, or the UI contract.
 */
export type AgentId = string;

export interface AgentRequest {
  /** Immutable snapshot of the position. The agent must not mutate it. */
  readonly state: GameState;
  /** Legal moves in canonical order for state.turn. */
  readonly legalMoves: readonly Move[];
}

export interface AgentContext {
  /** Deterministic random source derived from the match seed and position. */
  readonly rng: () => number;
  /** Aborted when a match is reset, a mode changes, or auto-play is paused. */
  readonly signal?: AbortSignal;
}

export interface Agent {
  readonly id: AgentId;
  /** Select exactly one of the supplied legal moves. */
  chooseMove(request: AgentRequest, context: AgentContext): Promise<Move>;
}

export type AgentTier = "Piece of cake" | "Easy" | "Fine" | "Hard" | "Trained";

export interface AgentDescriptor extends Agent {
  readonly id: AgentId;
  readonly name: string;
  readonly tier: AgentTier;
  /** One-line description for the match-setup panel. */
  readonly blurb: string;
  /** Longer explanation for the rulebook and documentation. */
  readonly how: string;
}
