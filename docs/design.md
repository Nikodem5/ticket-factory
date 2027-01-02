# Design

Why the factory is built the way it is. How to use it is in the [README](../README.md), and the words are in the [glossary](../GLOSSARY.md).

## Choices

- **A script decides, not an agent.** In [experiment 001](experiments/001-one-ticket.md) a large model looked after one coder, and that cost about 90 times more than the coder. Here the dispatcher is a cheap model that starts what the script names.
- **Every role starts fresh.** A model rereads its whole conversation with every call, so the long planning chat ends with the plan. Later agents get only what they need, as files.
- **An optional agent can check the plan before you approve it.** Everyone after the planner treats the plan as the truth, so a wrong rule goes through every later check. In [experiment 003](experiments/003-plan-checker.md) a new Opus agent found the known gap in all three runs, for about $1.50 each. Cheaper models missed it. In [004](experiments/004-small-tweak-vs-baseline.md) and [005](experiments/005-refactoring-vs-baseline.md), it added nothing on clear single-ticket plans. So `plan-check` is opt-in: use it for ambiguous, multi-ticket or high-stakes specs, and skip it for straightforward ones. The plan checker only reports: the planner fixes the plan, and you decide. The script makes sure that it changes nothing in the project, and that each finding names a rule. `start` reports `Plan check: skipped (optional).` when it didn't run.
- **Tests come first, from someone else, without a throwaway solution.** A coder who writes the tests repeats their own misunderstandings in them. The test writer writes tests directly from the tickets and existing code, checking helpers and expected values against existing code; `submit` confirms every suite fails on the unmodified repo. The earlier throwaway-solution and broken-versions loop was removed after [experiment 007](experiments/007-test-writer-ablation.md) showed it cost 42% extra time and 16% extra money while changing zero tests.
- **Fast checks per ticket, full `verify` at start and end.** Re-running the entire test suite on every coder submission and every merge wasted ~6 of 15 minutes in [experiment 004](experiments/004-small-tweak-vs-baseline.md). Now `start` confirms the baseline with full `verify`, ticket submissions and merges run only `quickVerify` (if set) plus the locked tests, and `finish` runs full `verify` once on the feature branch after all tickets and hidden feature tests pass. If full `verify` fails at `finish`, the script creates a `feature` fix ticket with the failure output.
- **Coders see their ticket tests but not the feature tests.** They can fix failures themselves, and something independent is still left at the end.
- **A bug needs a proof.** It stops reviews from going around in circles over opinions, and the proof stays in the project as a test.
- **Tickets that run together can't share files.** The script refuses a plan where they do.
- **It never touches your checkout.** Agents work in their own worktrees. The run is stored in `~/.factory/<project>/<name>`.

## Harnesses

A harness is the program that runs the agents. The script decides the same steps in all of them. Only [`harnesses.ts`](../skills/factory/scripts/harnesses.ts) knows how each one starts an agent: who makes the worktree, which models it can use, and what `start` and `next` print.

| Harness | Dispatcher | Starts agents with | Worktree made by | Models |
|---|---|---|---|---|
| `t3-code` (default) | a new thread | `delegate_task` | T3 Code | exactly as in `models.json` |
| `claude-code` | your session | the `Agent` tool | Claude Code | the newest Opus, Sonnet or Haiku. Others on the list are skipped |
| `antigravity` | your session | `invoke_subagent` | Antigravity (`branch`) | `flash_lite`, `flash`, `pro`, or the one of your session |
| `dsh` | your session | `subagent`, or `dsh --profile headless` | the script | the one of your session, unless you list `dsh` models |
| `cli` | none, the script does it | `claude -p`, `pi -p`, `agy --print`, `dsh --profile headless` | the script | as in `models.json`. `dsh` uses the model of its profile |

Choose one for new runs with `ticket-factory setup` (`npm run setup` in a clone), with `FACTORY_HARNESS`, or in `~/.factory/config.json`. The environment wins. A run keeps the harness it started with, because its jobs already have models that fit.

```json
{
  "harness": "cli",
  "cli": {
    "commands": { "review": ["claude", "-p", "--model", "{model}", "--permission-mode", "auto", "--add-dir", "{run}"] },
    "timeoutMinutes": 60
  }
}
```

`commands` has the name of a role, or a `providerInstanceId` from `models.json`. A role wins. The script fills in `{model}`, `{effort}`, `{job}`, `{run}` (the run's folder), `{git}` (the project's Git folder) and `{prompt}`. Without `{prompt}`, the prompt goes to the program's stdin.

With `cli`, `run <run>` starts all agents and returns when the run is done or you have to decide. `run <run> --dry-run` only shows the commands. If it is interrupted, run it again. The output of each agent is in the run's `logs` folder.

- **A dispatcher in your session costs more than a cheap model in a new one**, because it rereads the planning chat with every call. `cli` costs nothing for dispatching.
- **Every agent needs to write outside its worktree**: to the run's folder and, for commits, to the project's Git folder. The shipped commands allow that and never switch off permission checks. An agent that isn't allowed to do something hands in nothing, and its log says why.
- **The script removes the worktrees it makes** as soon as a job is over, including work that was never handed in. Submitted commits stay under `refs/factory/` until the run is done.

## Installing from npm

Node.js runs TypeScript directly, but refuses to inside `node_modules`. Agents start the script through the linked skill, so a wrapper alone wouldn't help them. So [`ticket-factory`](../bin/ticket-factory.mjs) keeps a copy of `skills/` in `~/.factory/.package`, and the links point there. It compares the files with every command and replaces those that differ.

- **It needs no build**, and the published files are the ones in the repository.
- **The links outlive the package**, also when `npx` empties its cache.
- **The copy can be old.** After an update, agents use the old files until the next `ticket-factory` command. A run that is still going gets the new ones in the middle, as it would after `git pull` in a clone.

A clone runs in place and makes no copy.

## Cleaning up

When the pull request is open, every submitted commit is in the feature branch. So the script then removes the run's refs and worktrees, and keeps `state.json`, `plan/` and `reports/` as records.

A run that stops halfway keeps everything, because you may want to go on. `clean <run>` gives it up: agents that still work can't hand in anymore, and the output lists commits that were never merged. It never deletes the feature branch, which may hold merged tickets, and it refuses while a process that the script started is still running.

## Numbers

`state.json` has the times of the run and, for each job, `durationMs`, `retries` (jobs just before it that handed in nothing), `fixRounds` (the round it belongs to) and, if known, `tokens` and `costUsd`. `status <run>` turns them into tables for an [experiment](experiments/README.md).

- **Time since the start** includes waiting for you. **Agent time** adds up the jobs, so with parallel coders it can be longer.
- A job's time goes from `begin` to handing in. If it handed in nothing, it goes to the moment when someone noticed.
- **Tokens and cost are only as complete as the reports.** With `cli`, the script reads them from the last line of an agent's output that is a JSON object with `total_cost_usd` and `usage`, or with `tokens` and `costUsd`. For Claude, add `"--output-format", "json"` to its command in `config.json`. Otherwise the dispatcher can pass them on: `finished <run> <job> --tokens 1200 --cost-usd 0.05`. Tokens include cached ones. The planner and the dispatcher aren't counted.

## Limits on a run

These numbers are starting points and not measured results. They are constants at the top of [`factory.ts`](../skills/factory/scripts/factory.ts).

| Limit | Value | What a higher number would cost |
|---|---|---|
| Coders at once | 3 | No extra tokens. But every coder and every check runs the project's tests on your computer, and coders who work at the same time can't see each other's code |
| Fix rounds for a ticket | 2 | More paid rounds on a ticket that probably needs a decision from you |
| Agents in a row that end without handing in anything | 2 | More paid attempts at a ticket that may be impossible |

More coders help only when more than three tickets are ready at the same time. Most features don't have that many, because a foundation ticket comes first and shared files keep tickets apart.

## Known weaknesses

- **The plan check is tested on one plan only.** The test writer, coders and reviewers all treat a ticket as the truth, and in [experiment 002](experiments/002-first-real-feature.md) wrong rules went through every check. [Experiment 003](experiments/003-plan-checker.md) shows that a plan checker finds such rules, but not yet that fewer bugs are left at the end of a run.
- **The plan can change after its check.** The script doesn't ask for a new one. The planner decides if that is worth the money.
- **Tests are still a major cost.** In [experiment 002](experiments/002-first-real-feature.md) the test writer took 40% of the money (before the throwaway-solution loop was removed after [experiment 007](experiments/007-test-writer-ablation.md)). Lean test writing hasn't been measured yet on a feature with a UI page.
- **Reviews of small tickets are expensive.** In the toy run, reviewing about 40 lines cost $0.50, mostly for the agent's starting prompt and not for the code. In experiment 002 a small ticket cost as much to review as a large one. So prefer fewer, larger tickets. One big ticket can be cheaper than three small ones.
- **Parallel coders repeat each other.** In the toy run two of them wrote the same helper. Shared code belongs in the foundation ticket.
- **Feature tests aren't secret.** They are on the same computer, and nothing stops a coder from searching for them.
- **Reviewers see one ticket at a time.** Only the feature tests check that the parts fit together.
- **Only `t3-code` has run with real agents.** The other harnesses are tested with scripted agents and against the documentation of each program.
- **Old worktrees can stay.** The script removes only those it made. T3 Code keeps its own after a run. Remove them there or with `git worktree remove`.
- **A restart isn't automatic.** If the harness or the computer stops, tell the dispatcher to run `next`, or repeat `run` with the `cli` harness. An agent that was working is not restarted by itself.
