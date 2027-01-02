# Contributing

Ideas, bug reports and experiments are welcome. For anything bigger than a small fix, open an issue first so we can agree on the approach.

## The main rule

The factory should get better, not bigger. A new role, step or rule needs a problem from a real run that it solves.

If your change claims to make the factory cheaper, faster or better, measure it and write it up in `docs/experiments/NNN-name.md`, including its limits. Start from the [template](docs/experiments/TEMPLATE.md). A result that shows no improvement is worth publishing too.

## Set up

You need Node.js 24 or newer and Git.

```bash
git clone https://github.com/Nikodem5/ticket-factory
cd ticket-factory
npm install
npm run check   # types
npm test        # whole runs with scripted agents; free, needs no T3 Code
```

| Folder | Contents |
|---|---|
| `skills/factory/` | The planner's skill, the script and the list of models |
| `skills/factory-*/` | One skill for each other role |
| `bin/` | The `ticket-factory` command |
| `test/` | Tests that play every agent in a small real project |
| `docs/` | [Design](docs/design.md) and [experiments](docs/experiments/README.md) |
| `GLOSSARY.md` | The words this project uses. Use them in code, skills, docs and issues |

A rule that must always hold belongs in the script. A skill can only ask an agent to follow it.

## Pull requests

Nobody pushes to `main` directly, maintainers included.

1. Branch from `main` (or fork) and keep the PR to one change.
2. Run `npm run check` and `npm test`. Add a test when behavior changes.
3. If users will notice the change, add a line to [CHANGELOG.md](CHANGELOG.md).
4. Give the PR a title that says what it does, like "Show the cost of each role in the summary". The title and description become the commit message.
5. The `check` job must pass, and the branch must be up to date with `main`. PRs are squash-merged.

## Never commit

- API keys or tokens
- Conversations or run folders from `~/.factory`: they can contain private prompts and code
