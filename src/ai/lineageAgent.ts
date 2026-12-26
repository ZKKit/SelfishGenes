import type { Move } from "../engine";
import { OnnxPolicyValueModel } from "./onnxModel";
import { searchNeuralMcts, selectModelAction } from "./neuralMcts";
import type { AgentContext, AgentDescriptor, AgentRequest } from "./types";

/** Model/search metadata. The ONNX weights live in public/models/lineage.onnx. */
export const LINEAGE_MODEL_URL = new URL(
  "models/lineage.onnx",
  typeof document !== "undefined" ? document.baseURI : "http://localhost/",
).href;
export const LINEAGE_SIMULATIONS = 48;
export const LINEAGE_CPUCT = 2.0;

let lineageModelPromise: Promise<OnnxPolicyValueModel> | null = null;

function getLineageModel(): Promise<OnnxPolicyValueModel> {
  lineageModelPromise ??= OnnxPolicyValueModel.load(LINEAGE_MODEL_URL).catch((error: unknown) => {
    // Let a later turn retry a transient loading failure.
    lineageModelPromise = null;
    throw error;
  });
  return lineageModelPromise;
}

async function chooseLineage(request: AgentRequest, context: AgentContext): Promise<Move> {
  if (request.state.status !== "playing") {
    throw new Error("An agent cannot move in a finished match.");
  }
  if (request.legalMoves.length === 0) {
    throw new Error("An agent was asked to move with no legal moves.");
  }
  if (request.legalMoves.length === 1) return request.legalMoves[0] as Move;

  context.signal?.throwIfAborted();
  const model = await getLineageModel();
  context.signal?.throwIfAborted();
  const search = await searchNeuralMcts(request.state, model.evaluator, {
    simulations: LINEAGE_SIMULATIONS,
    cPuct: LINEAGE_CPUCT,
    signal: context.signal,
  });
  const chosen = selectModelAction(search.root, 0);
  if (chosen === null) throw new Error("Lineage search returned no move.");
  if (!request.legalMoves.some((move) => move.from === chosen.move.from && move.to === chosen.move.to)) {
    throw new Error("Lineage search returned an illegal move.");
  }
  return chosen.move;
}

export const lineage: AgentDescriptor = {
  id: "lineage",
  name: "Lineage",
  tier: "Trained",
  blurb: "AlphaZero-style policy/value network with PUCT Monte Carlo tree search.",
  how: `Lineage is the trained neural agent. It encodes the position from the side-to-move's perspective, runs PUCT MCTS guided by the policy/value network, and plays the most-visited move. This checkpoint is searched locally in the browser with ${LINEAGE_SIMULATIONS} simulations per move.`,
  chooseMove: chooseLineage,
};
