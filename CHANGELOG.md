# Changelog

Changes that users will notice. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## Unreleased

### Added

- Usage guide ([`docs/guide.md`](docs/guide.md)) grounded in Experiments 001–008, covering when to use the factory by feature complexity, ticket sizing, `quickVerify` vs. `verify`, optional `plan-check` and harnesses
- Optional `quickVerify` field in `plan.json` for fast targeted checks (e.g. typecheck or lint) that run on coder submissions and per-ticket merges
- `retry --unlock-tests` and `retry --replace-test <file>=<path>` so a user can unlock or swap a wrong locked test when retrying a stopped ticket
- Persistent `Ticket.decisions` shown under `# User decisions` to every subsequent coder and reviewer across fix rounds

### Fixed

- `stuck` now pins and records a clean new commit on the ticket so work isn't lost and `accept` works when the user approves it
- Synthetic `feature` ticket now keeps all merged tickets' test suites locked and includes every original ticket's spec and user decisions
- `STOPPED` output now offers `accept` only when a stopped ticket has submitted/recorded code, and mentions `--unlock-tests` / `--replace-test` for stopped tickets
- Pre-create the `reports/` directory in `start` and `begin` (for `review` and `plan-check` jobs) before the first reviewer runs
- Made `AGENTS.md` and `GLOSSARY.md` instructions explicitly conditional (`if they exist`) across all skills

### Changed

- Full `verify` now runs once at `start` (baseline) and once at `finish` on the feature branch after all tickets and feature tests pass, instead of on every coder submission and merge; a `finish` failure triggers a `feature` fix ticket
- Removed the throwaway-solution and broken-versions loop from `factory-tests` (after Experiment 007 showed it added 42% time and 16% cost while changing no tests)
- Made `plan-check` explicitly optional in `/factory` with a 3-bullet rule of thumb; `start` now prints `Plan check: skipped (optional).` when skipped

## 0.2.0

The first version on npm.

### Added

- `npm i -g ticket-factory`, and a `ticket-factory` command for setup, doctor and everything that you run by hand
- `/factory`: plan a feature with an agent, then let others write tests, build and review it
- A plan checker looks for gaps in the plan before you approve it. You can skip it
- Other harnesses than T3 Code: Claude Code, Antigravity, dsh, or command line agents without a dispatcher. Choose one with `FACTORY_HARNESS` or in `~/.factory/config.json`
- `npm run setup`: choose the harness, the models and where the skill is linked, by answering questions or with options. It can also remove the links
- `npm run doctor` checks the installation
- `status <run>` shows time, failures and retries per role and job, and tokens and cost where they are known. `summary` shows the same
- `clean <run>` gives up a run and removes its worktrees and refs. With `--purge`, also its folder
- Glossary of the words this project uses

### Fixed

- `/factory` works in Gemini: the installer now links the skill into the folder that Gemini reads

### Changed

- A finished run removes its refs and all worktrees that the script made
- Moved here from [pi-toolbelt](https://github.com/Nikodem5/pi-toolbelt), where the first version was built
