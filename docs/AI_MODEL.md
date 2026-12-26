# AI players and the Lineage learning stack

## Where things stand

SelfishGenes has a deterministic rules engine, a clean `Agent` boundary, four
handcrafted levels, the trained **Lineage** level, and an **AlphaZero-style
training stack**. Lineage now uses a checkpoint trained on the 15 × 15 board;
its previous 13 × 13 checkpoint is retired. Training details are in
[`TRAINING.md`](TRAINING.md).

| Agent | Tier | Method |
| --- | --- | --- |
| **Drift** | Piece of cake | Uniformly samples one legal move using a seeded RNG. |
| **Starter** | Easy | Applies every legal move and lets the opponent choose their best reply, using a handcrafted evaluation to pick the best worst-case score (two-ply minimax). |
| **Sage** | Fine | Depth-4 selective alpha-beta search: ranks all legal moves with the handcrafted evaluation, keeps the strongest 48 root candidates, then keeps the four best-ordered continuations at deeper nodes. Stops on a forced win. |
| **Oracle** | Hard | Iterative-deepening alpha-beta from 2 to 6 plies. Root ordering carries across passes; each pass keeps the top 48 root candidates and four ordered continuations at deeper nodes. Stops on a forced win. |
| **Lineage** | Trained | 414,737-parameter policy/value CNN trained by self-play to iteration 120; guides 48 simulations of PUCT MCTS locally in the browser. |

Sage and Oracle use the same static evaluation: material, legal mobility, and
cancer contact. When it is White's turn (the Life update after Black's move is
still pending), the
static evaluation reads the position through one "null-move" Life projection so
scores stay comparable across plies. These are heuristics, not Elo ratings:
always test both colours with several seeds.

The earlier Lineage experiments used a 13 × 13 board, 26+26 opening cells,
1352 actions, and a [4, 13, 13] input tensor. Those results and exported
weights are retired; they do not describe the current 15 × 15 opening. The
shipped model was trained from scratch on the new rules and is exported as
[`public/models/lineage.onnx`](../public/models/lineage.onnx) from iteration 120.

## The agent contract

Everything a computer player needs is in [`src/ai/types.ts`](../src/ai/types.ts):

```ts
interface Agent {
  readonly id: string;
  chooseMove(request: AgentRequest, context: AgentContext): Promise<Move>;
}

interface AgentRequest {
  state: GameState;                  // immutable snapshot
  legalMoves: readonly Move[];       // canonical order, for state.turn
}

interface AgentContext {
  rng: () => number;                 // deterministic, position-specific
  signal?: AbortSignal;              // cancel when paused / reset / superseded
}
```

An agent receives only the current position and its legal moves. It must return
one of the supplied moves, must not mutate the snapshot, and should check or
otherwise respect `context.signal` during long work. The return type is a
Promise so local search, WebAssembly/ONNX inference, WebGPU inference, or a
future inference service all fit the same interface.

### How the learner is wired

Lineage is a registered trained agent in `PLAYABLE_AGENTS` and `DESCRIPTORS`:

- [`src/ai/lineageAgent.ts`](../src/ai/lineageAgent.ts) implements `Agent`. It
  loads the ONNX model lazily, runs PUCT MCTS for 48 simulations, and returns
  the most-visited root move. It checks `context.signal` before and after the
  search.
- [`src/ai/modelEncoding.ts`](../src/ai/modelEncoding.ts) turns a position into
  the canonical 4 × 15 × 15 tensor, maps legal moves to the 1800-action layout,
  and applies a legal-action softmax.
- [`src/ai/neuralMcts.ts`](../src/ai/neuralMcts.ts) is the async PUCT search,
  including terminal-value signs and visit-count selection.
- [`src/ai/onnxModel.ts`](../src/ai/onnxModel.ts) wraps the wasm-only ONNX
  Runtime Web build. Its runtime files are in
  [`public/ort`](../public/ort), and the iteration-120 Lineage weights are
  [`public/models/lineage.onnx`](../public/models/lineage.onnx).
- [`src/ai/agents.ts`](../src/ai/agents.ts) registers the four handcrafted
  levels in `AGENT_LIST`, which keeps the Node arena independent of ONNX, and
  appends the Lineage descriptor to the browser's `PLAYABLE_AGENTS` list.

`AgentId` is a string, so match configuration, history, downloaded records, and
both computer selectors can pick up a new model without schema changes. Records
store the agent's ID and a display label; deterministic replays of stochastic
baselines also use the recorded seed.

To register another model, implement the interface, add a descriptor and put
it in the appropriate list. Run `npm run typecheck`, `npm test`, and
`npm run test:e2e`, then benchmark both colours before describing it as a
strong opponent.

### The browser stack

The game remains fully local: when a trained model is available, the
policy/value network and MCTS run in the browser on the same immutable engine
state used by the UI. ONNX Runtime Web is loaded only when a Lineage turn is
  scheduled, so the handcrafted levels and Human-vs-Human play do not pay for, or
require, the model/wasm download. A started search is cancelled through the
scheduler's `AbortSignal` on pause, rematch, review, or replacement.

The Vite dev config serves one ONNX Runtime Emscripten glue file raw because
Vite would otherwise try to transform a file under `public/` as source. The
production build copies `public/ort` and `public/models` as static assets.
See [`TRAINING.md`](TRAINING.md) for exported metadata, parity checks, and the
current latency numbers.

## Position and action encoding for a model

These are the conventions implemented in both the Python trainer and TypeScript
agent.

- **Board tensor.** `[4, 15, 15]` float32, always from the **side-to-move's
  perspective**: channel 0 is the side-to-move's cells, channel 1 the
  opponent's cells, channel 2 cancer cells, channel 3 is the completed-round
  count divided by 511 (a constant plane). Cells are row-major with the board
  bounded at 15 × 15.
- **Move / action.** `{ from: number, to: number }` uses 0-based square indices.
  A legal move takes one of `state.turn`'s cells to an empty in-bounds Moore
  neighbour. A model action is `fromSquare * 8 + directionIndex`, with
  directions in this fixed order: NW, N, NE, W, E, SW, S, SE. There are
  `225 * 8 = 1800` possible action indices; only the legal subset is used.
- **Policy head.** The value head returns one scalar in `[-1, 1]` from the
  side-to-move's perspective. The policy head returns 1800 logits; apply the
  legal mask and softmax over legal actions only. Training targets are root
  visit counts from MCTS.
- **Legal mask.** `getLegalMoves(state)` returns every legal move in canonical
  order (source ascending, then destination ascending). Only sample or argmax
  over this set. The neural encoding reorders those moves by the direction
  layout above.
- **Timing features.** `state.turn === "B"` means Black has moved and the Life
  update is still pending; `state.turn === "A"` while playing means the board
  is after a Life update (or is the untouched opening board). `state.round` is
  completed rounds. `state.status`/`state.result` capture terminal positions;
  terminal values are win `+1`, draw `0`, loss `-1` for the side to move.
- **Canonical hash key.** For transposition tables, use
  `turn + round + board` (or omit `round` when the search does not reach the
  511 horizon). `encodeBoard` is a convenient board component.

The Python conventions live in
[`training/selfishgenes/rules.py`](../training/selfishgenes/rules.py); the
TypeScript equivalents are in
[`src/ai/modelEncoding.ts`](../src/ai/modelEncoding.ts). All rules, including
precedence at the round limit, are specified in [`RULES.md`](RULES.md).

## Match records and the arena

The download button in the **Move record** panel saves the current match as
`selfishgenes-record-v1` JSON. It works while a match is in progress or after
it finishes. For finished human-vs-computer or computer-vs-computer games this
is a supervised-learning example: initial state, move sequence, actor, Life
summaries, and result. The upload button in the same header imports an exported
record: unfinished matches resume at their latest position, while finished ones
open at move 0 for timeline playback. Imported records are validated by
replaying every move through the engine (see [`RULES.md`](RULES.md) §8), so the
browser doubles as a manual save/load and replay tool for dataset collection.
The current AlphaZero trainer instead generates its own MCTS self-play examples
with the parity-checked Python engine; match records are not required as
training input.

From the arena:

```bash
# Show per-move play and summary lines for two games
npm run arena -- --black oracle --white sage --games 2 --seed 41 --verbose

# Append self-play records as JSON Lines
npm run arena -- --black oracle --white oracle --games 100 --seed 1000 --out data/selfplay.jsonl
```

Available Node arena IDs: `drift`, `sage`, `oracle`, `oracle-hard`. Each JSONL line is a
`selfishgenes-record-v1` record (see `serializeMatchRecord` in
[`src/game/match.ts`](../src/game/match.ts)). Seeds are reproducible, and the
arena/browser use the same engine and handcrafted agent implementations. Legacy
ids map as follows: `sage` is Starter, `oracle` is Sage, and `oracle-hard` is
the new Oracle. The
Node arena does not load ONNX; Lineage is available in the browser selectors
using the exported iteration-120 model.

A record's `history` entries contain:

```json
{
  "ply": 2,
  "round": 1,
  "player": "B",
  "actorLabel": "Sage",
  "actorKind": "computer",
  "move": { "from": 169, "to": 154 },
  "evolution": { "births": 21, "deaths": 43, "born": { "black": 10, "white": 11, "cancer": 0 }, "lost": { "black": 21, "white": 22, "cancer": 0 } },
  "result": null
}
```

## Where to go next

The full design, commands, and measured results are in
[`TRAINING.md`](TRAINING.md). Natural next steps are:

1. Evaluate iteration 120 over more randomized openings against Oracle and
   the other baselines, reporting both colours, W/D/L, terminal reasons, and
   latency.
2. Scale simulations, games, or network size if CPU budget permits.
3. Consider GPU/WebGPU inference or a local inference service if latency
   becomes limiting; the `Agent` interface already supports async work and
   cancellation.
