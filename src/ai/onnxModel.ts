import type { InferenceSession } from "onnxruntime-web";
import { BOARD_SIZE, type GameState } from "../engine";
import {
  encodeModelInput,
  legalModelActions,
  maskedSoftmax,
} from "./modelEncoding";
import type { NeuralEvaluation, NeuralEvaluator } from "./neuralMcts";

type OrtModule = typeof import("onnxruntime-web/wasm");

const MODEL_INPUT_NAME = "input";
const POLICY_OUTPUT_NAME = "policy_logits";
const VALUE_OUTPUT_NAME = "value";

let ortPromise: Promise<OrtModule> | null = null;

/** Load the wasm-only ONNX Runtime build lazily, only when a model agent is used. */
async function loadOrt(): Promise<OrtModule> {
  if (ortPromise === null) {
    ortPromise = import("onnxruntime-web/wasm").then((ort) => {
      // The files in public/ort are served as-is. The Vite dev middleware in
      // vite.config.ts serves the glue .mjs directly so the dev server never
      // tries to transform it as source code.
      ort.env.wasm.wasmPaths = new URL("ort/", document.baseURI).href;
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.proxy = false;
      return ort;
    });
  }
  return ortPromise;
}

/**
 * A loaded ONNX policy/value network. All inference happens locally in the
 * browser via WebAssembly; no game state or request leaves the machine.
 */
export class OnnxPolicyValueModel {
  private constructor(
    private readonly ort: OrtModule,
    private readonly session: InferenceSession,
    private readonly policyOutput: string,
    private readonly valueOutput: string,
  ) {}

  static async load(modelUrl: string): Promise<OnnxPolicyValueModel> {
    const ort = await loadOrt();
    const session = await ort.InferenceSession.create(modelUrl, {
      executionProviders: ["wasm"],
      graphOptimizationLevel: "all",
    });
    const policyOutput = session.outputNames.includes(POLICY_OUTPUT_NAME)
      ? POLICY_OUTPUT_NAME
      : (session.outputNames[0] ?? POLICY_OUTPUT_NAME);
    const valueOutput = session.outputNames.includes(VALUE_OUTPUT_NAME)
      ? VALUE_OUTPUT_NAME
      : (session.outputNames[1] ?? VALUE_OUTPUT_NAME);
    return new OnnxPolicyValueModel(ort, session, policyOutput, valueOutput);
  }

  async evaluate(state: GameState, signal?: AbortSignal): Promise<NeuralEvaluation> {
    signal?.throwIfAborted();
    const actions = legalModelActions(state);
    const input = new this.ort.Tensor("float32", encodeModelInput(state), [
      1,
      4,
      BOARD_SIZE,
      BOARD_SIZE,
    ]);
    const outputs = await this.session.run({ [MODEL_INPUT_NAME]: input });
    signal?.throwIfAborted();

    const policyTensor = outputs[this.policyOutput];
    const valueTensor = outputs[this.valueOutput];
    if (!policyTensor || !valueTensor) {
      throw new Error("The model did not return both policy and value outputs.");
    }
    const logits = policyTensor.data as Float32Array;
    const valueData = valueTensor.data as Float32Array;
    const rawValue = Number(valueData[0] ?? 0);
    return {
      value: Number.isFinite(rawValue) ? Math.max(-1, Math.min(1, rawValue)) : 0,
      priors: maskedSoftmax(logits, actions),
    };
  }

  readonly evaluator: NeuralEvaluator = (state, signal) => this.evaluate(state, signal);
}
