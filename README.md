# ticket-factory

[![check](https://github.com/Nikodem5/ticket-factory/actions/workflows/check.yml/badge.svg)](https://github.com/Nikodem5/ticket-factory/actions/workflows/check.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Turns an idea into a reviewed pull request. You answer questions and decide the structure, and a team of coding agents does the rest. It runs in [T3 Code](https://t3.codes), because each role uses a different model. [Other harnesses](docs/design.md#harnesses) work too, but are only tested with scripted agents.

**Status:** first version, tried live on one toy project and one real feature. See [what is tested](#tried-so-far).

## Why

In [the first experiment](docs/experiments/001-one-ticket.md), a cheap model built a real feature for $0.06. The large model that looked after it cost about 90 times more, and the code passed every test while it still had two bugs.

So here a script does the looking after, and a different model reviews every ticket. Each change to the factory should be measured in the same way, so that it gets better and not just bigger.

## How it works

```mermaid
flowchart TD
  you([You]) <-->|questions, structure| planner[Planner]
  planner <-->|plan, findings| checker[Plan checker]
  planner -->|approved plan| dispatcher[Dispatcher + script]
  dispatcher --> tests[Test writer]
  tests -->|ticket tests| coders[Coders, up to 3 at once]
  coders -->|check passes| reviewer[Reviewer, new for each ticket]
  reviewer -->|proven bug, at most 2 rounds| coders
  reviewer -->|no proven bug| branch[Feature branch]
  tests -->|feature tests| branch
  branch -->|all tickets merged| pr[Pull request]
  pr --> you2([You merge])
```

1. Type `/factory` and your idea in a new thread. The **planner** asks questions in rounds, shows the options for the structure, and writes the tickets. A **plan checker** then looks for gaps in the plan, unless you skip it. Nothing is built before you approve the plan.
2. The planner opens a new thread for the **dispatcher** and is finished.
3. The **test writer** writes tests for every ticket and for the whole feature.
4. **Coders** build the tickets, up to three at a time, each in its own worktree.
5. A new **reviewer** checks each ticket. A bug counts only with a test that proves it.
6. The script merges finished tickets into the feature branch, one at a time, and runs the check again after each.
7. When the feature tests pass, you get one pull request. Only you merge it.

If a ticket still has a proven bug after two fix rounds, or an agent says it can't be done, the dispatcher asks you.

The [design page](docs/design.md) gives the reason for each of these choices, and the [glossary](GLOSSARY.md) defines the words.

## Set up

You need T3 Code or [another harness](docs/design.md#harnesses), Git, Node.js 24 or newer, and the [GitHub CLI](https://cli.github.com) for issues and pull requests.

```bash
git clone https://github.com/Nikodem5/ticket-factory
cd ticket-factory
npm run setup
npm run doctor
```

`setup` asks which harness and models you want, and where to link the skill: `~/.claude/skills` (Claude Code), `~/.gemini/config/skills` (Gemini), `~/.agents/skills` (Pi and dsh), or your own folder. Keep the cloned folder, because the links point to it. `doctor` checks the installation.

With options it asks nothing, for example for Claude Code alone:

```bash
npm run setup -- --harness claude-code --preset claude-only --targets claude --yes
```

`npm run setup -- --help` lists all options, and `--uninstall` removes the links. `npm run install:factory` only links the skill in all three places and keeps the default settings.

## Models

[`skills/factory/models.json`](skills/factory/models.json) lists the models of each role. To change them, run `npm run setup`, or put your own list for a role in `~/.factory/models.json`. The presets are `multi`, `claude-only`, `gemini-only`, `deepseek-only` and `dsh-only`. With the last three, the same model writes and reviews the code.

A role can have several models. New coding jobs go to the one that this run has used least, so three tickets at once run on three models. If an agent ends without handing in anything, the next one uses another model from the list.

The planner is whatever model you start `/factory` with.

## During and after a run

The script is `skills/factory/scripts/factory.ts`. Run it with `node` in your project:

| Command | What it does |
|---|---|
| `status <run>` | Shows progress, time, failures and, if known, cost, as markdown tables |
| `clean <run>` | Gives up a run that isn't done, and removes its worktrees and refs. Keeps the feature branch and the run's records |
| `clean <run> --purge` | Also deletes the run's folder in `~/.factory` |

A finished run cleans up after itself.

## Tried so far

| | Toy project (2026-12-29) | [Real feature](docs/experiments/002-first-real-feature.md) (2026-12-30) |
|---|---|---|
| Tickets | 3, two of them in parallel | 2, one after the other |
| Planner | plan written by hand | $2.01 |
| Test writer | $1.13 | $3.50 |
| Coders | not fully priced | $0.79 |
| Reviewers | $1.53 | $2.40 |
| Dispatcher | $0.007 | $0.01 |
| Time after approval | 6 min | 23 min |
| Fix rounds | 0 | 0 |
| Bugs found afterwards | 0 | 11 rare ones, all caused by the plan |

Costs are list prices. Most of the models ran on subscriptions.

| | Tested |
|---|---|
| Planner's handover, issues, test writing, coding, reviews, merging, the pull request | live |
| Parallel coders | live, on the toy project only |
| Plan check, fix rounds, tickets that don't fit together, stopping for the user | with scripted agents only |

## Next

1. Measure the plan check in a real run: it worked well in [a separate test](docs/experiments/003-plan-checker.md). Then a cheaper test writer.
2. `/factory-migrate`: rewrite a repository's existing issues as factory tickets.

[Suggest something else](https://github.com/Nikodem5/ticket-factory/issues/new/choose).

## Documentation

- [Design](docs/design.md): the reason for each choice, and the limits
- [Experiments](docs/experiments/README.md): what was measured, and how
- [Glossary](GLOSSARY.md)
- [Changelog](CHANGELOG.md)

## Contributing

Bug reports, ideas and experiments are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). For security problems, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). The skills are adapted from Matt Pocock's, see the [notices](THIRD_PARTY_NOTICES.md).
