"""Build the portable training bundle uploaded to Google Drive for Colab.

Run after stopping local training:

    .\\.venv\\Scripts\\python.exe scripts\\make_colab_bundle.py

The bundle contains the Python training package, the 15x15 config, and a
consistent snapshot of the local run (latest checkpoint, replay buffer, metrics,
and related files). The Colab notebook extracts the code to temporary VM disk
space and copies the run snapshot into Google Drive when it is newer than the
Drive copy.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


ROOT = Path(__file__).resolve().parent.parent
RUN_NAME = "az_15x15_cpu_v1"
RUN_STATE = ROOT / "training" / "runs" / RUN_NAME
OUTPUT = ROOT / "colab" / "SelfishGenes_Colab_bundle.zip"

RUN_FILES = (
    "latest.pt",
    "buffer.npz",
    "best.pt",
    "metrics.jsonl",
    "train.log",
    "config.json",
    "weights_selfplay.pt",
)


def latest_iteration() -> int | None:
    metrics = RUN_STATE / "metrics.jsonl"
    if not metrics.exists():
        return None
    lines = [line for line in metrics.read_text(encoding="utf-8").splitlines() if line.strip()]
    if not lines:
        return None
    return int(json.loads(lines[-1])["iteration"])


def main() -> None:
    if not (RUN_STATE / "latest.pt").exists():
        raise SystemExit(f"No checkpoint found at {RUN_STATE / 'latest.pt'}")
    if not (RUN_STATE / "buffer.npz").exists():
        raise SystemExit(f"No replay buffer found at {RUN_STATE / 'buffer.npz'}")

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    temporary = OUTPUT.with_suffix(".zip.tmp")
    if temporary.exists():
        temporary.unlink()

    files: list[str] = []
    with ZipFile(temporary, "w", compression=ZIP_DEFLATED, compresslevel=6) as archive:
        def add(path: Path, archive_name: str) -> None:
            if path.is_file():
                archive.write(path, archive_name)
                files.append(archive_name)

        add(ROOT / "training" / "__init__.py", "training/__init__.py")
        for path in sorted((ROOT / "training" / "selfishgenes").glob("*.py")):
            add(path, f"training/selfishgenes/{path.name}")
        add(
            ROOT / "training" / "configs" / "az_15x15_cpu_v1.json",
            "training/configs/az_15x15_cpu_v1.json",
        )
        add(ROOT / "training" / "requirements.txt", "training/requirements.txt")
        for name in RUN_FILES:
            add(RUN_STATE / name, f"training/runs/{RUN_NAME}/{name}")
        add(
            ROOT / "scripts" / "make_colab_bundle.py",
            "scripts/make_colab_bundle.py",
        )
        add(
            ROOT / "colab" / "SelfishGenes_Training.ipynb",
            "colab/SelfishGenes_Training.ipynb",
        )
        add(ROOT / "colab" / "README.md", "colab/README.md")
        info = {
            "created_utc": datetime.now(timezone.utc).isoformat(),
            "latest_iteration": latest_iteration(),
            "run_name": RUN_NAME,
            "files": files,
        }
        archive.writestr("COLAB_BUNDLE_INFO.json", json.dumps(info, indent=2) + "\n")

    temporary.replace(OUTPUT)
    print(f"Wrote {OUTPUT} ({OUTPUT.stat().st_size / 1_000_000:.1f} MB)")
    print(f"Run snapshot: iteration {latest_iteration()}")
    print(f"Files in bundle: {len(files) + 1}")


if __name__ == "__main__":
    main()
