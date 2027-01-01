# Experiments

Does the factory build features that work, what does it cost, and which part should improve next? The answers are measured here.

| # | Question | Result | Status |
|---|---|---|---|
| [001](001-one-ticket.md) | Can a cheap worker build a real feature from a ticket, and where does the money go? | Yes, after one fix round. Worker $0.06, orchestrator about $5.59. All tests passed on a first attempt that had two bugs. | Case study, one run, before the factory existed |
| [002](002-first-real-feature.md) | Does the whole factory work on a real feature, and what do the checks miss? | Yes, on the first attempt, for $8.71. The test writer cost the most. The bugs came from the plan, so no later role caught them. | Case study, one run |
| [003](003-plan-checker.md) | Would a fresh agent find mistakes in the plan, and which model? | Yes. Opus found the known gap in 3 of 3 runs for $1.47 each, Neon and Flash in none. Together they found 13 real problems. | 9 runs on one plan, not built in |
| [004](004-small-tweak-vs-baseline.md) | Is the factory worth it for a small change, compared with one agent? | No. Both passed all 20 checks, for $0.77 and $2.39. With the plan checker ($2.99) the result was slightly better, and a bug caused by the plan was gone. | One run per arm, task 1 of the [benchmark suite](004-benchmark-suite.md) |

## How changes are tested

1. **Look first.** Find the problem in a real run before changing anything.
2. **Change one thing**, and compare it with the version before.
3. **Check the outcome.** Tests from someone other than the coder decide whether a feature works. A cheaper or faster run that fails is not an improvement.
4. **Count every role.** A cheap coder means nothing if the agents around it are expensive.
5. **Report the limits.** Say how many runs there were and what the numbers can't show. Publish results that didn't work too.

Conversations and run folders stay private because they can contain prompts and code.

## Add one

Copy [TEMPLATE.md](TEMPLATE.md) to `NNN-short-name.md`, add a row above and open a pull request.
