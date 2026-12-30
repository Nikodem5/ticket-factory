# Design

Why the factory is built the way it is. How to use it is in the [README](../README.md), and the words are in the [glossary](../GLOSSARY.md).

## Choices

- **A script decides, not an agent.** In [experiment 001](experiments/001-one-ticket.md) a large model looked after one coder, and that cost about 90 times more than the coder. Here the dispatcher is a cheap model that starts what the script names.
- **Every role starts fresh.** A model rereads its whole conversation with every call, so the long planning chat ends with the plan. Later agents get only what they need, as files.
- **Tests come first, from someone else.** A coder who writes the tests repeats their own misunderstandings in them.
- **Coders see their ticket tests but not the feature tests.** They can fix failures themselves, and something independent is still left at the end.
- **A bug needs a proof.** It stops reviews from going around in circles over opinions, and the proof stays in the project as a test.
- **Tickets that run together can't share files.** The script refuses a plan where they do.
- **It never touches your checkout.** Agents work in their own worktrees. The run is stored in `~/.factory/<project>/<name>`.

## Limits on a run

These numbers are starting points and not measured results. They are constants at the top of [`factory.ts`](../skills/factory/scripts/factory.ts).

| Limit | Value | What a higher number would cost |
|---|---|---|
| Coders at once | 3 | No extra tokens. But every coder and every check runs the project's tests on your computer, and coders who work at the same time can't see each other's code |
| Fix rounds for a ticket | 2 | More paid rounds on a ticket that probably needs a decision from you |
| Agents in a row that end without handing in anything | 2 | More paid attempts at a ticket that may be impossible |

More coders help only when more than three tickets are ready at the same time. Most features don't have that many, because a foundation ticket comes first and shared files keep tickets apart.

## Known weaknesses

- **No agent checks the plan.** The test writer, coders and reviewers all treat a ticket as the truth. In [experiment 002](experiments/002-first-real-feature.md) wrong rules went through every check. [Experiment 003](experiments/003-plan-checker.md) tested an agent for this, but it isn't built in.
- **Tests are the biggest cost.** In the same run the test writer took 40% of the money. It writes a throwaway solution to try its tests on, so the feature is written twice.
- **Reviews of small tickets are expensive.** In the toy run, reviewing about 40 lines cost $0.50, mostly for the agent's starting prompt and not for the code. In experiment 002 a small ticket cost as much to review as a large one. So prefer fewer, larger tickets. One big ticket can be cheaper than three small ones.
- **Parallel coders repeat each other.** In the toy run two of them wrote the same helper. Shared code belongs in the foundation ticket.
- **Feature tests aren't secret.** They are on the same computer, and nothing stops a coder from searching for them.
- **Reviewers see one ticket at a time.** Only the feature tests check that the parts fit together.
- **Old worktrees stay.** T3 Code keeps them after a run. Remove them there or with `git worktree remove`.
- **A restart isn't automatic.** If T3 Code or the computer stops, tell the dispatcher to run `next`. An agent that was working is not restarted by itself.
