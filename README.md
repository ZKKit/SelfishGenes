# SelfishGenes

**English** · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [Français](README.fr.md) · [Español](README.es.md) · [Latina](README.la.md)

I am a human. This game was designed 100% by me (a human!),
with the aid of the ruleset from Conway’s Game of Life, and I asked an
open-source LLM to help with the code and translation. I had been thinking about
how to make a three-player game with only two players (how interesting!),
and I did not want a nothing-special game that feels like
just another reskinned version of Chess/Go. That is how SelfishGenes came to be.
This is a two-player game of cellular survival on a 15 × 15 board.
I hope you enjoy it! For a human, defeating a 4-ply-depth agent (Sage) already
puts you among the top minds!

**A two-player game of cellular survival on a 15 × 15 board.**
Move your cells, let Conway's Game of Life reshape the board, and try to keep
your colony alive while the other gene pool disappears.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

![SelfishGenes — opening position](docs/screenshot.png)

## Play locally in three steps

You only need **[Node.js](https://nodejs.org/) 22.12 or newer**. npm is included
with Node.js. No account, API key, or browser extension is needed.

1. **Install Node.js.** Download the current **LTS** version from
   [nodejs.org](https://nodejs.org/) and finish the installer. If a terminal was
   already open, close it and open a new one afterwards.
2. **Open a terminal in the project folder.**

   - Windows: open the `SelfishGenes` folder in File Explorer, click the address
     bar, type `powershell`, and press Enter.
   - macOS: right-click the folder in Finder and choose **New Terminal at
     Folder** (or open Terminal and `cd` to the folder).
   - Linux: open a terminal in the project folder.

3. **Run these two commands.** `npm install` is needed only the first time and
   downloads the dependencies. `npm run dev` starts the local game server.

   ```bash
   npm install
   npm run dev
   ```

Open **http://127.0.0.1:5173** in your browser. Leave the terminal open while
you play. Press **Ctrl+C** in the terminal to stop the server.

> **If the command is not recognised:** check that Node.js was installed
> correctly by running `node --version` and `npm --version`. Open a new terminal
> after installing Node.js. The game needs Node.js 22.12 or later.

The browser game runs entirely on your computer. Training the neural agent in
Python is optional; everything needed to play is installed by `npm install`.

## Your first game

1. Leave **Human vs Human** selected and click **Start new match**.
2. On your turn, click one of **your own cells** (a highlighted black or white
   disc), then click a highlighted empty square next to it.
3. Black moves first, then White. After White's move, both players click
   **Acknowledge** (or press **Space**) to run the Life update.
4. The game announces the winner. Start another match whenever you like.

You can change the mode, computer opponent, and tempo in **Match setup**. New
settings take effect after you click **Start new match**.

Want an easier first game? Choose **Human vs Computer**, pick **Drift**, and
press **Start new match**. Drift is the random opponent. For the complete rules
and keyboard controls, open **Field guide** in the app's header.

### How a round works

- Move exactly **one** of your cells to an empty square that touches it
  (horizontal, vertical, or diagonal). You cannot pass or capture.
- After Black and White have both moved and acknowledged, the whole board updates
  once, simultaneously, using **Conway's Game of Life (B3/S23)**:
  - a live cell with 2 or 3 live neighbours survives;
  - an empty square with exactly 3 live neighbours is born;
  - all other live cells die.
- Every live cell counts as a neighbour, including grey **cancer** cells.
- Three Black parents create a Black cell; three White parents create a White
  cell. Any other parent combination creates cancer.

You win by being the last colony with cells, or by leaving the opponent with no
legal move. If both gene pools are still alive after round 511, the match is a
draw. The full specification is in [`docs/RULES.md`](docs/RULES.md).

## Ways to play

| Mode | What it does |
| --- | --- |
| **Human vs Human** | Two people play on the same screen. |
| **Human vs Computer** | Play Black or White against one of the built-in agents. |
| **Computer vs Computer** | Watch two agents play; pause, step, or change the tempo. |

### Computer players

| Agent | Level | How it plays |
| --- | --- | --- |
| **Drift** | Piece of cake | Picks a random legal move. A friendly first opponent. |
| **Starter** | Easy | Two-ply minimax using material, mobility, and cancer exposure. |
| **Sage** | Fine | Four-ply alpha-beta search with a 48-move root beam. |
| **Oracle** | Hard | Six-ply iterative-deepening alpha-beta search with a 48-move root beam. |
| **Lineage** | Trained | A small neural network plus PUCT MCTS, running locally in the browser. |

The handcrafted agents are not Elo-rated. Oracle searches deeper than Sage and
takes longer to think. The trained Lineage player uses the ONNX model in
[`public/models`](public/models) and runs 48 simulations per move on your
computer.

## Features

- Complete 15 × 15 game with legal-move hints, last-move highlights, populations,
  and round counter.
- Human, human-vs-computer, and computer-vs-computer play.
- **Field guide** inside the game, covering every rule and edge case.
- **Replay and history review** with first/previous/next/latest controls, a
  timeline slider, and Play replay.
- **Save and load matches** as JSON files through the Move record panel.
- **Flip board** view without changing the actual game state.
- Keyboard play and accessible labels for screen readers.
- **Six interface languages:** English, Simplified Chinese, Traditional Chinese,
  French, Spanish, and Latin. The language choice is remembered on your device.
- Responsive layout for desktop, tablet, and phone screens.
- Optional Python training pipeline and a Google Colab notebook for creating new
  neural agents.

## Save, replay, and continue a match

Use the icons in the **Move record** panel to download a match as JSON or import
one back. An unfinished record continues from its latest position. A finished
record opens at the beginning so you can replay it.

The timeline stays visible before the first move, but its controls are disabled
until there is something to replay. While reviewing an earlier position, the
board is read-only; use **Return to latest** to continue. Download a record first
if you want to keep a match before importing another one. Files over 10 MB are
rejected.

## Useful commands

Run commands from the project folder.

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the development server at http://127.0.0.1:5173. |
| `npm run build` | Type-check and create an optimized build in `dist/`. |
| `npm run preview` | Serve the production build locally. |
| `npm run typecheck` | Check the TypeScript types. |
| `npm test` | Run the TypeScript unit tests with Vitest. |
| `npm run test:e2e` | Run the Playwright browser tests. Google Chrome must be installed. |

Current test totals: **81 TypeScript unit tests**, **78 Python tests**, and
**19 Playwright browser tests**. The browser tests start the local server
automatically. See [`CONTRIBUTING.md`](CONTRIBUTING.md) for the development
workflow.

## Additional documentation

- [Rules as implemented](docs/RULES.md) — the exact state machine and edge cases.
- [AI players and the Lineage model](docs/AI_MODEL.md) — agent architecture,
  encodings, records, and the CLI arena.
- [Training the neural agent](docs/TRAINING.md) — optional Python setup,
  self-play, evaluation, and ONNX export.
- [Training in Google Colab](colab/README.md) — optional notebook workflow.
- [Contributing](CONTRIBUTING.md) and [security notes](SECURITY.md).

## Project layout

```text
src/
  engine/        Pure TypeScript rules engine
  ai/            Handcrafted agents, neural MCTS, ONNX integration
  game/          Match flow, records, validation, replay data
  components/    React interface and built-in field guide
  i18n/          English-keyed translations for five additional languages
public/
  models/        Trained Lineage ONNX model and metadata
  textures/      Generated board and frame artwork
  ort/           ONNX Runtime Web runtime files
tests/e2e/       Playwright browser tests
training/        Optional Python rules engine, training, and tests
scripts/         CLI arena, fixture generators, and optional Colab helper
docs/            Rules, AI, training, and screenshots
colab/           Google Colab notebook, guide, and optional starting snapshot
```

The browser code is React + TypeScript + Vite. The rules engine has no DOM or
framework dependencies. The optional training stack uses PyTorch and exports a
browser-compatible ONNX model. See [`docs/AI_MODEL.md`](docs/AI_MODEL.md) for the
encoding details.

### Optional Python training environment

Python is **not** required to build, test, or play the web game. To train or
evaluate models, create a Python 3.13 environment and install the packages in
[`training/requirements.txt`](training/requirements.txt). The training guide
contains full PowerShell and Google Colab examples.

## Privacy and data

- SelfishGenes has no accounts, advertising, analytics, or telemetry.
- The game runs entirely in your browser. Match data stays on your computer.
- The only browser storage used by the app is local storage for the interface
  language.
- Downloading a record creates a local JSON file. Importing a record reads only
  the file you choose.
- The repository excludes local environments, installed packages, build output,
  caches, test output, and the large local `training/runs/` folders. A compact
  snapshot for the optional Google Colab workflow is included in
  `colab/SelfishGenes_Colab_bundle.zip`.

## Known limits

- No online multiplayer or automatic cloud saves. Use Download/Import to move a
  record between devices.
- History review is read-only; it does not rewind or branch the live match.
- Training is optional and CPU-heavy. The browser game does not need Python.

## License

SelfishGenes is licensed under the [MIT License](LICENSE).

Copyright © 2026 SelfishGenes contributors. Third-party dependencies keep their
own licenses; see `package.json`, `package-lock.json`, and the license files in
the installed packages.
