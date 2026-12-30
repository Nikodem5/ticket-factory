# 002: The factory built a real feature on its own, and its bugs were in the plan

**Date:** 2026-12-30 · **Factory:** `c1613d9` · **Runs:** one, so this is a case study and not a benchmark

> **Correction:** this report first said that the feature had one bug. [Experiment 003](003-plan-checker.md) found more, all rare and all caused by the plan. The numbers below are from the check right after the run.

## Question

Does the whole factory work on a real project, from the first question to the pull request? Which role costs the most, and what do the checks miss?

## Task

`vpp_compare_sequence_diagrams` for vpp-mcp, a Python project: compare the sequence diagrams of two Visual Paradigm files. [The feature issue](https://github.com/Nikodem5/vpp-mcp/issues/35) holds the plan, and [this pull request](https://github.com/Nikodem5/vpp-mcp/pull/38) is the result, merged.

| Ticket | Rules | Depends on |
|---|---|---|
| Shared helpers | 5 | |
| The comparison, the tool and the docs | 11 | Shared helpers |

## Method

The default models, with Gemini 4 Neon as the planner. The user answered two rounds of questions, approved the plan and did nothing else until the pull request was open.

After the run, a separate check outside the factory:

- the project's tests and lint on a fresh copy
- random pairs of diagrams, compared with a small independent program that knows the right answer
- hand-made cases with things that share a name
- 20 real project files, each compared with itself and with another version

## Result

| Check | Result |
|---|---|
| Ticket tests, feature tests, lint, CI | pass on the first attempt |
| Reviews | no bugs, 1 doubt and 8 smaller notes |
| Fix rounds | 0 |
| 346 random pairs, 212 of them really different | 0 wrong answers |
| 20 real files | all work |
| Hand-made cases | **1 bug, and the reviewer's doubt confirmed** |

**The bug:** a message moves from one participant to another that has the same class and no name. The tool says the diagrams are identical, because it writes both participants the same way.

The code does what the ticket says. The rule in the ticket is wrong, and the test writer, the coder and the reviewer all worked from that ticket. The bug is rare: none of the 20 real files has such a diagram. It is [reported](https://github.com/Nikodem5/vpp-mcp/issues/39) together with the reviewer's doubt.

## Cost

| Role | Model | Agents | Calls | Cost | Time |
|---|---|---|---|---|---|
| Test writer | Claude Opus 5.6 | 1 | 19 | $3.50 | 14 min 20 s |
| Reviewers | Claude Opus 5.6 | 2 | 15 | $2.40 | 2 min 34 s |
| Planner | Gemini 4 Neon | 1 | 30 | $2.01 | 14 min, with the user's answers |
| Coder, comparison | Claude Sonnet 5.6 | 1 | 7 | $0.76 | 2 min 35 s |
| Coder, helpers | DeepSeek Flash | 1 | 11 | $0.03 | 1 min 5 s |
| Dispatcher | DeepSeek Flash | 1 | 24 | $0.01 | |
| **Total** | | 7 | 106 | **$8.71** | 23 min after approval |

These are API list prices. The Claude and Gemini models ran on subscriptions.

- **The test writer took 40% of the money and most of the time.** It wrote 142 tests and a throwaway solution, and then broke that solution in about 60 ways to see if the tests notice. Two of the breaks got through at first, and it added tests for them.
- **A review costs $1.20**, for a small ticket and a large one alike. About 60% of it is reading, 30% the agent's starting prompt and 10% writing. Running the tests costs almost nothing, because the model reads only a few lines of the result.
- **Looking after the run costs a cent.** In [experiment 001](001-one-ticket.md) a large model did that, and planned and tested too, for $5.59.

## Limits

- One run. It can't show how often the factory succeeds.
- It isn't comparable with experiment 001: another feature, another planner, and the cost of 001's reviewer wasn't measured. So this doesn't show that the factory is cheaper.
- No baseline: nobody built the same feature with one large model alone.
- The two coders had tickets of different size, so their costs don't compare the models.
- The bug was found by someone who looked for shared names because of experiment 001.
- No ticket failed, so fix rounds and stopping for the user are still untested in a live run.

## Learned

- **No agent checks the plan.** Only the user approves it, and every later role treats it as the truth, so a mistake there reaches the end. The planner's instructions already say to ask about two things that share a name. It asked about diagrams and not about participants.
- **A thorough test writer leaves little for the reviewer.** It is worth measuring if small tickets need a review by an expensive model at all.
- **The feature is written twice**, once by the test writer as a throwaway solution and once by the coder. Making the test writer cheaper saves more than changing the coder.

## Next

Pick one change and measure it. The candidates are a short check of the plan before any test is written, and a cheaper test writer.
