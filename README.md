# ticket-factory

[![check](https://github.com/Nikodem5/ticket-factory/actions/workflows/check.yml/badge.svg)](https://github.com/Nikodem5/ticket-factory/actions/workflows/check.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Turns an idea into a reviewed pull request. You answer questions and approve a plan. Then a team of coding agents writes tests, builds the tickets and reviews them, each role with its own model, while a script decides every step. It needs Node.js 24 and has no dependencies.

**Status:** early. Tried live in [T3 Code](https://t3.codes) on one toy project and one real feature, and in parts in experiments with agents started by hand. The other harnesses are only tested with scripted agents. See [what is tested](#tried-so-far).

## Quickstart

You need [Node.js](https://nodejs.org) 24 or newer, Git, one of the [harnesses](#harnesses) below, and the [GitHub CLI](https://cli.github.com) for issues and pull requests.

```bash
npm i -g ticket-factory
ticket-factory setup
ticket-factory doctor
```

`setup` asks which harness and models you want and where to link the skill. `doctor` checks the installation. Then type `/factory` and your idea in your project.

Or from a clone, which you have to keep, because the links point to it:

```bash
git clone https://github.com/Nikodem5/ticket-factory
cd ticket-factory
npm run setup
npm run doctor
```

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

1. Type `/factory` and your idea in a new chat. The **planner** asks questions in rounds, shows the options for the structure, and writes the tickets. Optionally, a **plan checker** looks for gaps in the plan when the spec is tricky. Nothing is built before you approve the plan.
2. The planner hands over to the **dispatcher**, which starts the agents that the script names. In T3 Code that is a cheap model in a new thread.
3. The **test writer** writes tests for every ticket and for the whole feature.
4. **Coders** build the tickets, up to three at a time, each in its own worktree. Each submission runs `quickVerify` (if set) and the ticket's locked tests.
5. A new **reviewer** checks each ticket. A bug counts only with a test that proves it.
6. The script merges finished tickets into the feature branch, one at a time, and runs `quickVerify` and the merged locked tests after each.
7. When the hidden feature tests and the full `verify` suite pass on the feature branch, you get one pull request. Only you merge it.

If a ticket still has a proven bug after two fix rounds, or an agent says it can't be done, the dispatcher asks you.

The [usage guide](docs/guide.md) helps you pick the right workflow by feature complexity, the [design page](docs/design.md) gives the reason for each choice, and the [glossary](GLOSSARY.md) defines the words.

## Harnesses

A harness is the program that runs the agents. The steps are the same in all of them.

| Harness | `--harness` | Who starts the agents | Models | Tried with real agents |
|---|---|---|---|---|
| [T3 Code](https://t3.codes) (default) | `t3-code` | a cheap model in a new thread | any mix of providers | yes |
| Claude Code | `claude-code` | your session | Opus, Sonnet, Haiku | no |
| Antigravity | `antigravity` | your session | Gemini Flash Lite, Flash, Pro | no |
| DeepSeek Harness | `dsh` | your session | the one of your session, or listed `dsh` models | no |
| Direct CLI | `cli` | the script, without a model | any mix of `claude`, `pi`, `agy` and `dsh` | no |

Your session costs more as a dispatcher than a cheap model in a new thread, because it rereads the planning chat. Direct CLI costs nothing for that. The [design page](docs/design.md#harnesses) has the details and the settings.

## Commands

| Command | What it does |
|---|---|
| `ticket-factory setup` | Chooses harness, models and links. `--help` lists the options, `--uninstall` removes the links |
| `ticket-factory doctor` | Checks the installation |
| `ticket-factory status <run>` | Shows progress, time, failures and, if known, cost, as markdown tables |
| `ticket-factory clean <run>` | Gives up a run that isn't done, and removes its worktrees and refs. Keeps the feature branch and the run's records. `--purge` deletes those records too |
| `ticket-factory plan-check <run>` | Prints how to start an agent that looks for gaps in the plan. The planner does this for you |
| `ticket-factory run <run>` | Starts all agents of an approved run, with the `cli` harness. `--dry-run` only shows the commands |

A run is named `project/name`, for example `shop/gift-cards`. Use the last four in your project. `ticket-factory --help` lists the rest. In a clone, use `npm run setup`, `npm run doctor` and `node <clone>/bin/ticket-factory.mjs <command>`.

With options, `setup` asks nothing, for example for Claude Code alone:

```bash
ticket-factory setup --harness claude-code --preset claude-only --targets claude --yes
```

It can link the skill into `~/.claude/skills` (Claude Code), `~/.gemini/config/skills` (Gemini), `~/.agents/skills` (Pi and dsh), or your own folder.

### Update and remove

- **Update:** `npm i -g ticket-factory@latest`, then `ticket-factory doctor`. The npm version runs from a copy in `~/.factory/.package`, which the next `ticket-factory` command refreshes. Don't edit that copy.
- **npx:** `npx ticket-factory setup` works too, and its links stay. But there is no `ticket-factory` command afterwards, so a global install is better.
- **Remove:** `ticket-factory setup --uninstall`, then `npm rm -g ticket-factory`. Your settings and runs stay in `~/.factory`.

## Models

[`models.json`](skills/factory/models.json) lists the models of each role. To change them, run `setup` again, or put your own list for a role in `~/.factory/models.json`. The presets are `multi`, `claude-only`, `gemini-only`, `deepseek-only` and `dsh-only`. With the last three, the same model writes and reviews the code.

A role can have several models. New coding jobs go to the one that this run has used least, so three tickets at once run on three models. If an agent ends without handing in anything, the next one uses another model from the list.

The planner is whatever model you start `/factory` with.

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
| Parallel coders | live, on the toy project and in [006](docs/experiments/006-parallel-feature-vs-baseline.md) |
| Plan check | live, in 004 to 006 |
| Fix rounds | live, in 006 and [008](docs/experiments/008-live-fix-rounds-and-recovery.md) |
| Failing feature tests, `stuck` and `retry` | live, in 008, one run each with mistakes put in on purpose |
| A second fix round for the same ticket, stopping after two, a successful `accept` | with scripted agents only |
| Merge conflicts | not tested |

In 004 to 008 the agents were started by hand, without the dispatcher.

[Experiments 004 to 008](docs/experiments/README.md#what-004-to-008-say-together) compare the factory with one agent, and look at its parts:

- **It hasn't paid off yet.** On a small change, a refactoring and a feature with four tickets (004 to 006), one agent was faster and cheaper each time, and passed the same hidden checks.
- **Recovery works, with gaps.** All three runs of 008 ended with a correct feature, but one needed a locked test corrected by hand, because `retry` can't do that.
- **Read the scores of 004, 006 and 007 with care.** Claude Code's Agent tool copied the brief of the experiment into almost all of their agents, so they weren't blind. [008 found this](docs/experiments/008-live-fix-rounds-and-recovery.md#limits). 005 and the final runs of 008 aren't affected.

## Documentation

- [How to use it](docs/guide.md): when to use the factory, how to cut tickets, `quickVerify` vs. `verify`, and harnesses
- [Design](docs/design.md): the reason for each choice, and the limits
- [Experiments](docs/experiments/README.md): what was measured, and how
- [Next steps](docs/next-steps.md): what could come next, and what is still open
- [Glossary](GLOSSARY.md): the words this project uses
- [Changelog](CHANGELOG.md)

## Contributing

Bug reports, ideas and experiments are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). For security problems, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). The skills are adapted from Matt Pocock's, see the [notices](THIRD_PARTY_NOTICES.md).
