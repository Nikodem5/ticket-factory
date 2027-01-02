# Next steps

What could come after 0.2.0. Nothing here is built or promised, and the order within a section means nothing. As the [main rule](../CONTRIBUTING.md#the-main-rule) says, a change needs a problem from a real run, and a claim needs an [experiment](experiments/README.md).

## First: measure what is there

The harnesses other than T3 Code have only run with scripted agents. Real runs with them come before new features, because their numbers decide which ideas below are worth it.

## Found in experiments 004 to 008

Each comes from a real run, and none is built yet. Most rest on one run, and the agents of 004, 006 and 007 [weren't blind](experiments/008-live-fix-rounds-and-recovery.md#limits).

**Faster runs**

- **Drop the throwaway solution and the broken versions from `factory-tests`.** In [007](experiments/007-test-writer-ablation.md) they changed no test, and trying the broken versions took 40% of the time. Instead, check helpers and expected values against code that already exists. Measure it on a feature with a page before relying on it there.
- **Run the full `verify` less often.** In [004](experiments/004-small-tweak-vs-baseline.md), six full runs for one ticket took about six of 15 minutes. Skip the reviewer's run first, and let the merge do the full one.

**Recovery**, all from [008](experiments/008-live-fix-rounds-and-recovery.md#weak-points-found-in-the-factory)

1. Let `retry` replace a locked test that the user says is wrong.
2. Record the commit in `stuck`, so that the code isn't lost and `accept` can work.
3. Keep the user's decision with the ticket, so that it survives later fix rounds.
4. Keep the tests of all tickets locked in the `feature` ticket.
5. Give the `feature` ticket the texts of all tickets, so that its coder and reviewer know the rules.
6. Offer `accept` in the `STOPPED` text only when there is code.
7. Create `reports/` before `begin` prints a path in it.

008 also lists an eighth, harmless one: the skills name `AGENTS.md` and `GLOSSARY.md` even if a project doesn't have them.

## Light and full mode

The full factory is too much for a small change. In [experiment 002](experiments/002-first-real-feature.md) the test writer took 40% of the money, partly because it writes a throwaway solution to try its tests on. A small ticket cost as much to review as a large one.

- **Light mode** for small changes and refactorings: one ticket, no throwaway solution, perhaps a cheaper reviewer or no separate test writer.
- **Full mode** stays as it is, for features with several tickets or surprising rules.
- **Open:** who chooses the mode, and how many more bugs get through in light mode. Compare both on the same feature before one becomes the default.

## Checks for more kinds of work

"A test that fails" is a good proof for logic, but not for everything.

- **User interfaces:** run the feature in a browser, for example with Playwright, and attach screenshots as proof for the reviewer and for you.
- **Refactoring:** first write tests that record what the code does now, and require that they pass before and after. Today the script refuses ticket tests that pass before the feature exists, so this needs its own kind of ticket.
- These should be plugins that a plan asks for. The script still decides if they pass.

## Existing projects and monorepos

- **Start from your current branch.** With an `origin` remote, a run always starts from `origin/<base>`, so it can't build on local commits or on a branch in review.
- **`verify` per ticket.** In a monorepo, every ticket runs the checks of the whole project. A ticket could name the checks of its package, and the whole project is checked once at the end.
- **Local first.** `"github": false` already works without issues and a pull request, but each plan has to say so. It could be a setting, or the default.

## Long runs in a terminal

These are for the `cli` harness, where no app shows what happens.

- **Live dashboard:** tickets, agents, time and cost while `run` works. Today you call `status` in a second terminal.
- **`resume`:** continue after a crash or restart. Today you repeat `run`, and an agent that was interrupted loses its work.

## Cost

- **Read tokens and cost from each program:** `claude`, `dsh`, `pi` and `agy`. Today the script understands the JSON result of `claude -p --output-format json` and one simple format of its own. Everything else shows as unknown.
- **Budget limit:** stop and ask before a run costs more than you allowed. This needs the numbers above first, because a limit that misses half of the agents is worse than none.

## More skills and presets

- **`/factory-migrate`:** rewrite a repository's existing issues as factory tickets.
- **Maintenance:** sort incoming issues, and turn a bug report into a small run.
- **Cheaper presets:** Kimi, Qwen, and models through OpenRouter. Each needs at least one real run before it ships.

## Showing it

- A 30-second video or GIF of one run, from the idea to the pull request.
- A chart that compares the factory with one large model that builds the same feature alone. In [004 to 006](experiments/README.md#what-004-to-008-say-together) the single model was faster and cheaper each time, so the chart needs a task where the factory could win: one too large or too vague for one agent.

[Suggest something else](https://github.com/Nikodem5/ticket-factory/issues/new/choose).
