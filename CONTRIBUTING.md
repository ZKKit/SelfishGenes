# Contributing to SelfishGenes

Thank you for taking a look at the project! Bug reports, translation fixes,
documentation improvements, and focused pull requests are all welcome.

## Set up a development copy

1. Install **Node.js 22.12 or newer**.
2. In the project folder, install dependencies and start the local server:

   ```bash
   npm install
   npm run dev
   ```

3. Open http://127.0.0.1:5173 and check your change in the browser.

To run the browser tests, install **Google Chrome**. The Playwright configuration
uses Chrome and starts its own local Vite server if one is not already running.

```bash
npm run test:e2e
```

## Run the checks before opening a pull request

```bash
npm run typecheck
npm test
npm run build
```

If you changed the browser interface or game flow, also run:

```bash
npm run test:e2e
```

The optional Python training stack has separate tests. See
[`docs/TRAINING.md`](docs/TRAINING.md) for the Python environment and commands.

## Making a change

- Keep the rules engine in `src/engine/` pure and independent from React and
  the DOM. If you change a rule, update the field guide, `docs/RULES.md`, and the
  relevant tests together.
- Add a test for a bug fix when practical. Useful locations are
  `src/engine/engine.test.ts`, `src/game/*.test.ts`, `src/ai/*.test.ts`,
  `training/tests/`, and `tests/e2e/game.spec.ts`.
- Translations use the English interface text as the key. If you add a new
  message, add it to every language file under `src/i18n/`, and keep
  placeholders such as `{color}` unchanged.
- Keep commits focused on one change. Explain what changed and how you tested it.
- Do not commit generated or personal files such as `node_modules/`, `.venv/`,
  `dist/`, `training/runs/`, test output, API keys, or local machine paths.

## Reporting a bug

Include the mode you were playing (Human vs Human, Human vs Computer, or
Computer vs Computer), the interface language, browser and operating system,
and the steps to reproduce it. For visual problems, a screenshot is helpful —
please hide any personal information in it first.

For security or privacy concerns, follow [`SECURITY.md`](SECURITY.md) instead of
posting sensitive details in a public issue.

## License

By contributing, you agree that your contribution is licensed under the
project's [MIT License](LICENSE).
