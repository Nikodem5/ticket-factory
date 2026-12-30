# ticket-factory

[![check](https://github.com/Nikodem5/ticket-factory/actions/workflows/check.yml/badge.svg)](https://github.com/Nikodem5/ticket-factory/actions/workflows/check.yml)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

Turns an idea into a reviewed pull request. You answer questions and decide the structure, and a team of coding agents does the rest. It runs in [T3 Code](https://t3.codes), because each role uses a different model.

**Status:** first version, tried live on one toy project. See [what is tested](#tried-so-far).

## Why

In [the first experiment](docs/experiments/001-one-ticket.md), a cheap model built a real feature for $0.06. The large model that looked after it cost about 90 times more, and the code passed every test while it still had two bugs.

So here a script does the looking after, and a different model reviews every ticket. Each change to the factory should be measured in the same way, so that it gets better and not just bigger.

## How it works

```mermaid
flowchart TD
  you([You]) <-->|questions, structure| planner[Planner]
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

1. Type `/factory` and your idea in a new thread. The **planner** asks questions in rounds, shows the options for the structure, and writes the tickets. Nothing starts before you approve them.
2. The planner opens a new thread for the **dispatcher** and is finished.
3. The **test writer** writes tests for every ticket and for the whole feature.
4. **Coders** build the tickets, up to three at a time, each in its own worktree.
5. A new **reviewer** checks each ticket. A bug counts only with a test that proves it.
6. The script merges finished tickets into the feature branch, one at a time, and runs the check again after each.
7. When the feature tests pass, you get one pull request. Only you merge it.

If a ticket still has a proven bug after two fix rounds, or an agent says it can't be done, the dispatcher asks you.

The [design page](docs/design.md) gives the reason for each of these choices, and the [glossary](GLOSSARY.md) defines the words.

## Set up

You need T3 Code, Git, Node.js 24 or newer, and the [GitHub CLI](https://cli.github.com) for issues and pull requests.

```bash
git clone https://github.com/Nikodem5/ticket-factory
cd ticket-factory
npm run install:factory
```

This links the skill into `~/.agents/skills` (Pi), `~/.gemini/config/skills` (Gemini) and `~/.claude/skills` (Claude Code). Keep the cloned folder, because the links point to it. To remove the factory, delete the `factory` link in all three places.

## Models

[`skills/factory/models.json`](skills/factory/models.json) lists the models of each role. To change a role, put your own list for it in `~/.factory/models.json`.

A role can have several models. New coding jobs go to the one that this run has used least, so three tickets at once run on three models. If an agent ends without handing in anything, the next one uses another model from the list.

The planner is whatever model you start `/factory` with.

## Tried so far

One live run on a toy project (2026-12-29): a small price library with one foundation ticket and two parallel ones, and a plan written by hand.

| Role | Model | Agents | Cost |
|---|---|---|---|
| Dispatcher | DeepSeek Flash | 1, 31 calls | $0.007 |
| Test writer | Claude Opus 5.6 | 1 | about $1.13 |
| Coders | DeepSeek Flash, Claude Sonnet 5.6, Gemini Helium | 3 | Flash $0.004, others not priced |
| Reviewers | Claude Opus 5.6 | 3 | about $1.53 |

It took 6 minutes. Every ticket passed its first review, and separate edge cases tried by hand found no bug. Opus costs are list prices; the run used a subscription.

| | Tested |
|---|---|
| Test writing, parallel coding, reviews, merging | live, one run |
| Fix rounds, tickets that don't fit together, stopping for the user | with scripted agents only |
| Creating issues and the pull request, the planner's handover | not yet |

## Next

1. The first real feature, measured as experiment 002.
2. `/factory-setup`: choose models and rules by answering questions, without editing files.
3. `/factory-migrate`: rewrite a repository's existing issues as factory tickets.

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
