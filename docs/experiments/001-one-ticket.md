# 001: A $0.06 worker built a feature, and everything around it cost 90 times more

**Date:** 2026-12-29 · **Pi:** 1.11.0 · **Worker:** deepseek-flash, high thinking, with the tool filter from [pi-toolbelt](https://github.com/Nikodem5/pi-toolbelt) · **Runs:** one, so this is a case study and not a benchmark

## Question

Can a cheap Pi worker build a real feature from a written ticket, what do the checks around it catch, and where does the money go?

## Task

[`vpp_compare`](https://github.com/Nikodem5/vpp-mcp/issues/33) for vpp-mcp, a Python project with 120 passing tests: compare the class models of two Visual Paradigm files. The ticket has ten rules and names the five files that may change. The result is [this pull request](https://github.com/Nikodem5/vpp-mcp/pull/34), merged.

## Method

| Step | Who | What |
|---|---|---|
| 1. Ticket | Orchestrator, a large model in the main chat | Rules, boundaries, commands that must pass |
| 2. Hidden tests | Orchestrator | 22 tests and a private reference solution, written before the code. 11 deliberately wrong solutions check that the tests can fail |
| 3. Code | Worker, DeepSeek Flash in Pi | Works in its own Git worktree. Isn't told about the hidden tests |
| 4. Check | A script | Project tests, lint, hidden tests, only allowed files changed |
| 5. Review | Gemini, a different model | Gets the ticket and the diff. A bug counts only with a script that reproduces it |
| 6. Fix | The same worker | At most two rounds, then a person decides |
| 7. Merge | A person | After CI passes |

## Result

| | First attempt | After one fix round |
|---|---|---|
| Project tests and lint | pass | pass |
| 22 hidden tests | 22 pass | 22 pass |
| 3 tests added after the review | **0 pass** | 3 pass |
| Random projects with an answer that differs from the reference | **4 of 100** | 0 of 300 |

**The first attempt passed every test and still had two bugs.** It tracked renamed classes by name, not by ID, so it gave wrong answers when two things shared a name.

| Check | What it found |
|---|---|
| Hidden tests | Nothing. None of them covered two elements with the same name |
| Orchestrator reading the code | One bug |
| Review by another model | Both bugs, reproduced with scripts, and four quality notes. No false alarms |
| Random comparison with the reference | Differences caused by the same bugs. Also a case the ticket didn't cover: a renamed class whose constructor keeps the old name |

The random comparison was added after the fix, and then also run on the first attempt.

## Cost

| Role | Model calls | Cost | Working time |
|---|---|---|---|
| Worker, first attempt | 17 | $0.039 | 2 min 54 s |
| Worker, fix round | 10 | $0.022 | 2 min 2 s |
| Reviewer | not measured | subscription | 4 min 23 s |
| Orchestrator | 47 | **about $5.59** at list prices | not separated |

The orchestrator ran on a subscription, so $5.59 is what the same tokens would cost through the API. The whole ticket took 66 minutes, including the time a person spent reading, answering and learning how the process works.

| Orchestrator step | Cost |
|---|---|
| Ticket and hidden tests | $2.40 |
| Starting and checking the worker | $0.79 |
| Review | $0.85 |
| Fix round and random comparison | $1.21 |
| Pull request and merge | $0.34 |

- About $2.37 of it is rereading the conversation on every call. The ticket started in a chat that already held 216k tokens, and it grew to 364k.
- The worker started at 6,805 tokens and reached 144k. 97% of its input came from the cache, and 69% of its cost was output.

## Limits

- One ticket, one run. It can't show a success rate.
- No baseline: the orchestrator didn't build the same feature alone, so this doesn't show that a cheap worker saves money.
- The orchestrator's cost includes explaining each step to a person, and building checks that later tickets can reuse.
- The reference solution and the hidden tests have the same author, so they can share a blind spot. In effect the feature was also written twice.
- The hidden tests were on the same computer. The worker's commands never touched them, but nothing prevented it.

## Learned

- **Passing tests isn't the end of checking.** Tests cover what their author thought of. A different model and random inputs covered the rest.
- **Test the tests.** The deliberately wrong solutions exposed a test that could not fail, before the worker started.
- **The worker is no longer the expensive part.** Making it cheaper would save cents. Starting every ticket in a fresh, short chat and turning the orchestrator's steps into scripts is where the savings are.
- **Set the commit identity first.** The worker used the project's Git settings, which had a private email address. It was caught before the push.

## Next

Run the next ticket from a fresh chat with the same scripts, and compare the orchestrator's cost. Then let the large model build a ticket alone, as the missing baseline.
