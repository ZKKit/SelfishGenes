# Training the AlphaZero-style Lineage agent

## Current state: the 15 × 15 opening

The game rules changed on 2026-12-22. The board is now **15 × 15** with:

- Black/A in rows **1–3**: 16 cells forming four plus shapes without centres
  (three-column blocks A–C, E–G, I–K, M–O);
- White/B in rows **13–15**: 20 cells forming four X shapes (corners plus
  centre) in the same blocks; files D, H, L are empty;
- 225 squares, 78 legal opening moves, 1800 possible model actions (225 × 8),
  the same Life, turn-order and terminal precedence rules, and the round cap
  raised to **511**.

Training/CLI baseline names are historical and do not follow the browser
difficulty ladder: `sage` is the two-ply baseline now shown as **Starter**, and
`oracle` is the depth-four baseline now shown as **Sage — Fine**. The new
six-ply **Oracle — Hard** is browser-only.

The previous Lineage checkpoints and experiments were for the retired 13 × 13
opening (1352 actions). They were removed from the browser and **cannot be
resumed** against the new rules: the input tensor is now `[4, 15, 15]` and the
policy/value heads have different shapes. The old run directories
`training/runs/az_cpu_v1` … `az_cpu_v5` remain on disk only as historical
artifacts. Start a new model from random initialization.

The trained 15 × 15 **Lineage — Trained** level uses the **iteration-120**
checkpoint of `az_15x15_cpu_v1`: a 414,737-parameter network (64-channel,
four-residual-block CNN). It is exported to `public/models/lineage.onnx` with
the matching metadata and registered in the browser. Later step-count and
search-count experiments are archived separate branches and did not replace it.

## What was updated

| Part | Change |
| --- | --- |
| TypeScript engine | `BOARD_SIZE = 15`, 225-cell boards, new staggered initial formation, files A–O, ranks 1–15; all other rules unchanged |
| Board UI and textures | 15 × 15 grid, labels A1–O15, regenerated wood texture, updated field-guide copy, 225-cell and 16/20 count expectations |
| Record validation | final board encodings now require exactly 225 digits |
| Browser neural code | canonical input shape `[1, 4, 15, 15]`; 1800-action logits and legal masks |
| Python rules | `BOARD_SIZE = 15`, 225 squares, 1800 actions, same Life/terminal behavior |
| Python network | input `[N, 4, 15, 15]`, policy output 1800 logits, value head adapted automatically |
| Exported model | `public/models/lineage.onnx` and `.json` exported from the 15 × 15 iteration-120 checkpoint; Lineage is in `PLAYABLE_AGENTS` |
| Training config | new `training/configs/az_15x15_cpu_v1.json`; old configs are historical |
| Fixtures | both rule and baseline parity fixtures were regenerated for 15 × 15 |

## Rules parity and tests

[`training/selfishgenes/rules.py`](../training/selfishgenes/rules.py) is the
NumPy mirror of the TypeScript engine. `npm run parity:fixtures` regenerated
[`training/tests/fixtures/engine_parity.json`](../training/tests/fixtures/engine_parity.json)
from the TypeScript engine:

- initial board length 225, Black 16, White 20, Cancer 0;
- 78 legal opening moves (canonical action indices);
- 8 seeded random games, 232 plies, each move and snapshot compared field by field;
- 40 random Life cases, action directions, and terminal ordering tests.

The Python baseline parity fixture was also regenerated:
[`training/tests/fixtures/baseline_parity.json`](../training/tests/fixtures/baseline_parity.json).
It checks static-evaluation values, the seeded RNG, and Sage/Oracle move choices
against TypeScript on the new board. The Python Oracle is a faithful port of the
selective depth-4 search used for checkpoint validation. Both sides use the same
root beam (48 candidates) and deeper branch width (4 continuations per node).
This keeps the deeper Oracle practical on CPU while search still reaches four
plies.

Current verification totals: **81 TypeScript unit tests**, **78 Python tests**,
and **19 Playwright browser tests**, all passing. The browser suite includes
tests for the Lineage ONNX model, the six-ply Oracle level, all six interface
languages, fixed round-to-round layout, and the agent descriptions in setup,
the field guide, and all six languages.

## Network, MCTS and training

The learning design is unchanged except for the larger board:

- Input `[N, 4, 15, 15]`: side-to-move own cells, opponent cells, cancer cells,
  completed rounds / 511.
- Four 64-channel residual blocks with GroupNorm and ReLU.
- 8 logits per square → **1800 action logits**, index
  `from_square * 8 + direction_index`; masked softmax over legal actions only.
- One `tanh` value output from the side-to-move's perspective.
- D4 symmetry augmentation; PUCT MCTS with `c_puct = 2.0`; self-play root
  Dirichlet noise α = 0.3 / ε = 0.25; opening temperature 1.0 for 24 plies then
  0.2; targets are root visit distributions.
- Replay buffer with D4 augmentation; AdamW; policy cross-entropy plus value
  MSE; gradient clipping 2.0.

The new configuration `training/configs/az_15x15_cpu_v1.json`:

- 120-iteration horizon, 64 self-play games per iteration, 16 worker processes,
  128 MCTS simulations per move, 160 training steps per iteration;
- 320-game replay buffer; cosine learning rate 0.001 → 0.0001; batch size 128;
- Oracle-only validation: 4 games per colour (8 games) at 64 simulations every
  4 iterations; strict improvement saves `best.pt`;
- no resumed weights or buffer: this is a from-scratch run with seed 20261222.

The trainer supports the same practical controls as before:

- `--games N`: manual games per iteration;
- `--max-hours H`: clean stop after the current iteration at the wall-clock limit;
- `--workers N`, `--simulations N`, `--steps N`, `--eval-every N`, `--threads N`;
- `--progress` / `--no-progress`: nested tqdm bars for iterations, self-play,
  training and evaluation;
- `--iters/--iterations`, `--run-dir`, `--resume PATH`, `--reset-best`.

Note that `--reset-best` clears the validation baseline; use it when starting a
new phase/evaluation protocol, not when continuing the same run after an
interruption.

## Commands

Run from the repository root on Windows. The `.venv` from the prior training
stack already has PyTorch CPU, numpy, pytest, ONNX, ONNX Runtime, tqdm and
Pillow installed. A fresh environment:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --index-url https://download.pytorch.org/whl/cpu torch==2.16.0
.\.venv\Scripts\python.exe -m pip install -r training\requirements.txt
```

Fresh 15 × 15 training (single line in a terminal; no `--resume`):

```powershell
.\.venv\Scripts\python.exe -m training.selfishgenes.train --config training\configs\az_15x15_cpu_v1.json --max-hours 12 --progress
```

The `--games` value is the manual games-per-iteration knob; edit it without
touching other settings. A first-time run creates
`training/runs/az_15x15_cpu_v1/` with `config.json`, `train.log`,
`metrics.jsonl`, `latest.pt`, `best.pt`, `weights_selfplay.pt`, and
`buffer.npz`.

After an interruption, continue the same run from its own latest checkpoint
(keep the same run directory and do not reset the best score):

```powershell
.\.venv\Scripts\python.exe -m training.selfishgenes.train --config training\configs\az_15x15_cpu_v1.json --run-dir training\runs\az_15x15_cpu_v1 --resume training\runs\az_15x15_cpu_v1\latest.pt --max-hours 12 --progress
```

For the next phase, use a fresh run directory and resume from the checkpoint
you intentionally choose (`best.pt` or `latest.pt`); use `--reset-best` when the
new run should establish a new validation baseline. Do not reuse an old
13 × 13 checkpoint, and do not point `--resume` at a different phase's
checkpoint while reusing the previous run directory/buffer.

### Reusable stop-safe command

From the repository root, the same command both starts and resumes the run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\train.ps1 -Games 64 -MaxHours 12
```

- `-Games N` overrides `--games`: the number of self-play games per iteration.
- `-Steps N` overrides `--steps`: optimizer steps per iteration (default 160).
- `-Simulations N` overrides `--simulations`: self-play MCTS simulations per
  move (default 128).
- `-Iterations N` sets the total iteration target. Extending a finished
  120-iteration run reruns the cosine schedule toward the new target; for
  example `-Iterations 160 -Steps 320` continues from iteration 120.
- `-MaxHours H` overrides `--max-hours`: the wall-clock time cap for this
  terminal session. It stops cleanly after the current iteration, so a small
  overrun of the cap is possible.
- If `training/runs/az_15x15_cpu_v1/latest.pt` exists, the helper automatically
  adds `--resume` and continues that same run. If it does not exist, the helper
  starts fresh. Do not pass `--reset-best` when returning after a stop.
- Add `-NoEval` to skip the configured Oracle validation during this session.

You can run the same line after every stop by changing only the two numbers.
If you prefer to see the underlying Python flags, the helper is equivalent to
adding `--games N --max-hours H` and, when a checkpoint exists, `--resume
training\runs\az_15x15_cpu_v1\latest.pt` to the training command above.

Evaluation (checkpoint MCTS is deterministic at temperature 0):

```powershell
.\.venv\Scripts\python.exe -m training.selfishgenes.evaluate_cli --checkpoint training\runs\az_15x15_cpu_v1\best.pt --games-per-colour 8 --simulations 64 --opponents oracle --json-out training\runs\az_15x15_cpu_v1\eval_best_oracle_16.json
```

Because the evaluator is deterministic at temperature 0, seeds alone repeat the
same game within one colour. Add `--random-opening-plies 8` to sample uniform
random legal opening moves from a seed-derived RNG before MCTS begins. Black
games get 8 random plies and White games get 9, so the model is always to move
after the opening. Keep the same `--seed`, `--games-per-colour`,
`--simulations`, and opening depth when comparing checkpoints; then the same
opening positions are used for both models. `--simulations 256` gives the
fixed high-budget evaluation used for the search-256 comparison. The
`--json-out` record includes each game's `opening_actions` for verification.

Regenerate fixtures when rules change:

```powershell
npm run parity:fixtures
npm run parity:baselines
```

## Google Colab

Use the [Colab notebook](../colab/SelfishGenes_Training.ipynb) and the
[portable bundle](../colab/SelfishGenes_Colab_bundle.zip), following the
[Colab guide](../colab/README.md). The bundle contains the current training
package and a consistent snapshot of the local run (checkpoint, replay buffer,
metrics and log). Training runs with the run directory on Google Drive, so
every completed iteration is checkpointed there and can be resumed after a
disconnect. The export cell creates a zip that can be extracted over the local
run folder to continue on this computer. Run
`.\.venv\Scripts\python.exe scripts\make_colab_bundle.py` after further local
training to refresh the Drive bundle.

Choose a **GPU runtime** for batched self-play: `--device cuda` advances all
active self-play games together and evaluates every non-terminal leaf from one
simulation step in a single CUDA forward pass. Without that batching, a naive
CUDA port would be dominated by per-position launch overhead. The CPU worker
path remains the default and works unchanged. **TPU is not supported**: MCTS
is sequential per search and this trainer is not XLA-compiled. A Colab T4 may
still be slower or faster than the local 16-core CPU path; compare the
`selfplay ...` seconds in the first iteration and use whichever is faster.

## Exporting and refreshing the Lineage model

[`training/selfishgenes/export.py`](../training/selfishgenes/export.py) exports a
checkpoint to the browser-ready ONNX model:

```powershell
.\.venv\Scripts\python.exe -m training.selfishgenes.export --checkpoint training\runs\az_15x15_cpu_v1\snapshots\iter120\latest.pt --out public\models\lineage.onnx --meta public\models\lineage.json --simulations 48
```

The shipped [metadata](../public/models/lineage.json) records
`trainingIteration: 120`, `[1, 4, 15, 15]`, the 1800-action layout, and ONNX
CPU parity checks against PyTorch. The exported file is
[`public/models/lineage.onnx`](../public/models/lineage.onnx).

Lineage is registered under `id: "lineage"` in
[`src/ai/agents.ts`](../src/ai/agents.ts) and appended to `PLAYABLE_AGENTS`
after the four handcrafted levels. The browser suite has a regression test
that selects **Lineage — Trained**, confirms the ONNX request succeeds, and
waits for its neural MCTS move. After changing the export, run
`npm run typecheck`, `npm test`, `npm run test:e2e`, and `npm run build`.

## Picking the strongest checkpoint

Training validation is only 8 Oracle games (4 per colour) at 64 simulations, so
it is noisy. After the run, compare `best.pt`, `latest.pt`, and any other kept
checkpoint with a larger fixed-seed `evaluate_cli` run (16 or 32 games, both
colours), checking terminal lengths and colour split as well as score. Export
the strongest checkpoint. Iteration 120 is the shipped choice: with 32
randomized-opening games per model at a fixed 256 simulations against Sage, it
scored 0.7188 versus 0.6719 for the search-256 iteration-134 branch. The old
13 × 13 results (v1–v4) are retired history and should not be mixed with new
15 × 15 results.
