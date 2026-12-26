# Security and privacy

SelfishGenes is a local browser game. It has no server, accounts, database,
analytics, or network API, and it does not upload matches or personal data.

## Reporting a problem

If you find a security or privacy problem, please avoid posting sensitive
details in a public issue. If the repository is hosted on GitHub, use its
private vulnerability reporting option; otherwise contact the repository owner
privately. Include the affected version, browser, and a short description of
the issue.

## What belongs in the repository

- Do not commit API keys, access tokens, passwords, private keys, or personal
  configuration.
- Do not commit local machine paths, browser profiles, or generated test logs
  that may contain them.
- The project's `.gitignore` excludes dependency folders, virtual environments,
  build output, training runs, caches, and test results. Check `git status`
  before committing.
- The browser app stores only the interface language in local storage. Match
  records are saved or loaded only when you choose to download or import a file.

If private information is committed by accident, remove it from the files and
from Git history before making the repository public, and rotate any exposed
credentials.
