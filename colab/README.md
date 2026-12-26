# SelfishGenes on Google Colab

## Hardware choice

**Select a GPU runtime for Colab (recommended).** The optional
`--device cuda` self-play path advances all active self-play games together,
collects every non-terminal leaf from one simulation step, and runs one model
forward pass for that batch. With `GAMES = 64` the batch starts at up to 64
positions, which removes the per-position CUDA kernel-launch overhead.

**CPU runtime** still works as a fallback (the old 16-worker path), but
Colab's few CPU cores are much slower than the local desktop. **TPU is not
supported**: MCTS is sequential per search and this PyTorch trainer is not
XLA-compiled, so choose a GPU or CPU runtime, not TPU.

A Colab T4 may still be slower or faster than the local 16-core CPU path.
Compare the `selfplay ...` seconds in the first iteration. If GPU self-play is
not faster, continue training locally.

## Upload once

Create a folder named **SelfishGenes** in your Google Drive
(`My Drive/SelfishGenes/`) and upload both files from this local `colab/`
folder into it:

- `SelfishGenes_Training.ipynb`
- `SelfishGenes_Colab_bundle.zip`

The zip contains the Python training code, the 15x15 config, and a snapshot of
`training/runs/az_15x15_cpu_v1/` with `latest.pt`, `buffer.npz`, metrics, and
the related run files. It was built from the completed local run at iteration
120.

## Train

Open the notebook from Google Drive with Colab, choose **Runtime -> Change
runtime type -> GPU**, then run the cells in order:

1. **Mount Drive**
2. **Settings** and **Prepare Colab workspace**
3. **Train**
4. **Export snapshot** when you want to bring the result back home

Training writes to:

```text
MyDrive/SelfishGenes/runs/az_15x15_cpu_v1/
```

`latest.pt`, `buffer.npz`, metrics, and the log are saved there after every
completed iteration. If Colab disconnects, reconnect, run **Mount Drive** and
**Prepare Colab workspace** again, then run **Train** again. It resumes from
the newest `latest.pt` on Drive and keeps the replay buffer.

The defaults are 64 self-play games, 160 training steps, 128 simulations, and
an 8-hour cap per notebook run. Edit `GAMES`, `STEPS`, `SIMULATIONS`, and
`MAX_HOURS` in the Settings cell for a different session. `USE_GPU = True`
selects the batched CUDA self-play path; if CUDA is unavailable the notebook
prints a notice and falls back to CPU. Keep `EVALUATION = False` for now:
Oracle validation is very slow on Colab.

The setup cell compares the bundle's checkpoint with Drive's checkpoint:

- bundle newer than Drive -> imports the local snapshot into Drive;
- Drive newer than bundle -> keeps the newer Drive run.

Do not train the local and Colab copies at the same time; both would write
different states to the same logical run.

## Bring the result back to Windows

Run **Export snapshot**. It writes for example:

```text
MyDrive/SelfishGenes/exports/SelfishGenes_Colab_iter072_20261224-013500.zip
```

Download that zip from Google Drive. In Windows PowerShell, from the repository
root, extract it so its `training/runs/az_15x15_cpu_v1/` files replace the
local snapshot:

```powershell
Expand-Archive -LiteralPath "$HOME\Downloads\SelfishGenes_Colab_iter072_20261224-013500.zip" -DestinationPath . -Force
```

Then use the usual local command; `latest.pt` now marks the point reached on
Colab, so the same command continues from there:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\train.ps1 -Games 64 -MaxHours 12 -NoEval
```

## Continue locally, then return to Colab

After training locally again, rebuild the bundle and upload the new zip to
Drive, replacing the previous one:

```powershell
.\.venv\Scripts\python.exe scripts\make_colab_bundle.py
```

The next Colab session detects that the bundle iteration is newer than the
Drive run and imports it automatically.
