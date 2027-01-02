# Experiments

Does the factory build features that work, what does it cost, and which part should improve next? The answers are measured here.

| # | Question | Result | Status |
|---|---|---|---|
| [001](001-one-ticket.md) | Can a cheap worker build a real feature from a ticket, and where does the money go? | Yes, after one fix round. Worker $0.06, orchestrator about $5.59. All tests passed on a first attempt that had two bugs. | Case study, one run, before the factory existed |
| [002](002-first-real-feature.md) | Does the whole factory work on a real feature, and what do the checks miss? | Yes, on the first attempt, for $8.71. The test writer cost the most. The bugs came from the plan, so no later role caught them. | Case study, one run |
| [003](003-plan-checker.md) | Would a fresh agent find mistakes in the plan, and which model? | Yes. Opus found the known gap in 3 of 3 runs for $1.47 each, Neon and Flash in none. Together they found 13 real problems. | 9 runs on one plan, not built in |
| [004](004-small-tweak-vs-baseline.md) | Is the factory worth it for a small change, compared with one agent? | No. Both passed all 20 checks. One agent took 2.1 min and $0.81, the factory 14.9 min and $1.53, plus $0.73 for the planner. The plan checker (+$1.21) changed nothing for the user this time. | One run per arm, rerun with clean times, task 1 of the [benchmark suite](004-benchmark-suite.md) |
| [005](005-refactoring-vs-baseline.md) | Is the factory safer in a refactoring where nothing may change? | No. All arms kept every difference (366 of 366 cases). One agent took 16.9 min and $1.61, the factory 32.7 min and $4.79, plus $0.95 for the planner. The plan checker (+$1.61) found nothing. The factory's own tests catch 11 of 12 later mistakes, the single agent's 10. | One run per arm, task 2 of the [benchmark suite](004-benchmark-suite.md) |
| [006](006-parallel-feature-vs-baseline.md) | Do parallel tickets save time on a larger feature, and do the parts fit together? | They fit, without a conflict, and the three tickets ran 2.0× as fast as the sum of their steps (about 1.5× without the slowdown from sharing the computer). But that is a small part of the run. All arms passed 102 of 102 cases. One agent took 8.4 min and $2.50, the factory 83.4 min (20 of them one hang) and $12.02, plus $2.30 for the planner. With the plan checker it took 49.9 min and $11.35, and for the first time the check improved the result a little. | One run per arm, task 3 of the [benchmark suite](004-benchmark-suite.md) |
| [007](007-test-writer-ablation.md) | Does the test writer need its throwaway solution, and does it need Opus? | It didn't need the solution: 165 s instead of 285 s and $0.88 instead of $1.04, with the same 15 of 15 planted bugs caught and no wrong test. Trying broken versions took 40% of the time and changed no test. Sonnet took 93 s and $0.44 and also caught all 15, but missed more of a second, subtler set (10 of 15, lean Opus 13, current 15). | One run per arm, 12 rules without a UI, not built in |
| [008](008-live-fix-rounds-and-recovery.md) | Do fix rounds, tickets that don't fit together and stopping for the user work with live agents? | Yes, all three ended with a correct feature, for $1.12, $1.71 and $1.06. The reviewer proved the hidden bug on the first try, and the coder stopped at a contradiction and didn't work around it. But `retry` can't correct a wrong test, and the user's decision is lost after one more fix round. | One run per scenario, mistakes put in on purpose |

## What 004 to 008 say together

All five used [dsh-web-terminal](https://github.com/Nikodem5/dsh-web-terminal), with Claude 5.6 models at list prices. 004 to 006 compare the factory with one agent, 007 and 008 look at parts of the factory.

| | One agent | Factory | Hidden check |
|---|---|---|---|
| 004, small change | 2.1 min, $0.81 | 14.9 min, $1.53 | both 20 of 20 |
| 005, refactoring | 16.9 min, $1.61 | 32.7 min, $4.79 | both 366 of 366 |
| 006, four tickets | 8.4 min, $2.50 | 83.4 min, $12.02 | both 102 of 102 |

The factory's numbers are without the planner and the plan checker.

- **The factory works, but it hasn't paid off yet.** One agent was faster and cheaper each time, and passed the same checks. The factory did better only in small things that weren't scored.
- **The time goes into the tests.** Parallel coders help little, because the test writer comes first. 007 shows a cheaper way to write them.
- **Recovery works.** 008 shows which parts of `retry` and of the `feature` ticket to fix first.
- **Read the scores of 004, 006 and 007 with care.** Their agents could see the brief of the experiment, which says how they are scored and, in 004 and 006, names some of the cases. 008 found this, and [explains it](008-live-fix-rounds-and-recovery.md#limits). 005 and the final runs of 008 don't have this problem.
- **Not shown:** a task that is too large or too vague for one agent. That is where the factory would have to win.

## How changes are tested

1. **Look first.** Find the problem in a real run before changing anything.
2. **Change one thing**, and compare it with the version before.
3. **Check the outcome.** Tests from someone other than the coder decide whether a feature works. A cheaper or faster run that fails is not an improvement.
4. **Count every role.** A cheap coder means nothing if the agents around it are expensive.
5. **Report the limits.** Say how many runs there were and what the numbers can't show. Publish results that didn't work too.

Conversations and run folders stay private because they can contain prompts and code.

## Add one

Copy [TEMPLATE.md](TEMPLATE.md) to `NNN-short-name.md`, add a row above and open a pull request.
