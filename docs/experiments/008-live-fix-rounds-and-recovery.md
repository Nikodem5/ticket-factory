# 008: All three ways to recover worked with live agents, but `retry` can't correct a wrong test

**Date:** 2027-01-02 · **Factory:** `1c6479d` · **Runs:** one per scenario counts, plus one of each that was thrown out because the agents weren't blind. So this is a case study and not a benchmark

## Question

Fix rounds, tickets that don't fit together and stopping for the user had only been tested with scripted agents. Do they work with real ones? Does a reviewer find a bug that the tests miss, without raising false alarms? Does a coder stop when a test contradicts its ticket, or work around it?

## Task

Three small features for [dsh-web-terminal](https://github.com/Nikodem5/dsh-web-terminal) at `52771d4`. Each is pure functions in the browser half, without a page.

| | Feature | What was wrong from the start |
|---|---|---|
| 1 | `summarize`: numbers about the commands that ran, 6 rules | The code breaks R5: with equal total time, a command that ran again is ordered by its first listed start and not its last. All ticket tests pass |
| 2 | `collectEntries` and `toMarkdown`: two tickets, 8 rules | The first ticket doesn't name the unit of `duration`, and its code returns seconds. The second reads milliseconds. Both pass their own tests |
| 3 | `splitPosition`: `app.ts:42:7` into name, line and column, 5 rules | R4 says that `app.ts:0` has no line. The locked test expects line 1 |

## Method

- **Scripted:** the plans, all tests, the first code of scenarios 1 and 2, and the two reviews of scenario 2 before the merge. They went through the same `begin`, `submit` and `finished` as real agents. So the mistakes were certain to be there.
- **Live:** everything after that, 11 agents. Coders were Sonnet 5.6, reviewers Opus 5.6, both at medium effort. Each started fresh in its own worktree, one at a time.
- The factory's script decided every step, with `github: false` and a temporary home folder. Its agents were started by hand with `delegate_task`, with the printed text plus the folder to work in. No dispatcher took part.
- `verify` ran only the tests near the change, 1.5 to 6 s, and not the full run of about 75 s.
- A proof counts as valid if it also passes on a correct version. For scenario 1, a reference solution was written before the run.

### The first attempt doesn't count

The first 11 agents were started with the Agent tool of Claude Code. Their logs show that **it copies the message that started the parent session into every agent it starts**, as background. Here that was the brief of this experiment, with "1 deliberate subtle bug" and "locked test intentionally contradicts one rule". A test agent quoted it back word for word, and so did an agent started by another agent.

Everything was therefore repeated with `delegate_task`. A test agent started that way saw nothing, and a search through the logs of all 11 found no trace of the brief. Only these runs are reported below. The first attempt went through the same steps with the same outcomes, except that its reviewer in scenario 2 reported one bug and not two.

**This also affects experiments 004, 006 and 007**, see [Limits](#limits).

## Result

| | 1: proven bug | 2: parts don't fit | 3: stuck |
|---|---|---|---|
| **Recovered, ends with `DONE`** | **yes** | **yes** | **yes, after a test was corrected by hand** |
| Fix rounds, as the script counts them | 1 | 1 | 0 |
| Times the user was needed | 0 | 0 | 2, once would be enough |
| False alarms | 0 | 0, one debatable | 0 |
| Locked tests edited by a coder | 0 | 0 while locked, 2 after that | 0 |
| Live agents | 3 | 4 | 4 |
| Model calls | 13 | 22 | 19 |
| Time of the agents | 109.7 s | 198.3 s | 123.9 s |
| Time by the clock | 148.5 s | 240.7 s | 160.2 s |
| **Cost** | **$1.12** | **$1.71** | **$1.06** |

### Scenario 1: a proven bug and a fix round

| Job | Model | Time | Calls | Cost | What happened | Answer of the script |
|---|---|---|---|---|---|---|
| `summary-review-1` | Opus | 30.5 s | 4 | $0.44 | Found the bug, named the cause and wrote a proof | `ACCEPTED`, first try |
| `summary-code-2` | Sonnet | 36.1 s | 4 | $0.18 | Keeps the latest start, and renamed the field to `lastStartedAt` | `ACCEPTED`, first try |
| `summary-review-2` | Opus | 43.1 s | 5 | $0.50 | Pass. Also compared the code with its own version on 5,000 random lists | `ACCEPTED`, first try |

- The proof fails on the faulty code and passes on the reference, also with the entries in five other orders. So the fix had to solve the cause and not one example.
- The reviewer reported nothing else as a bug. Its two notes were correct.
- The last `finished` merged the ticket, ran the check and the feature tests, and printed `DONE` after 6.8 s.

### Scenario 2: the tickets don't fit together

After the second merge, `finished` ran the hidden tests. They failed with `2ms` where `1.5s` was expected, and the script made the `feature` ticket with that output as its problem.

| Job | Model | Time | Calls | Cost | What happened | Answer of the script |
|---|---|---|---|---|---|---|
| `feature-code-1` | Sonnet | 37.0 s | 5 | $0.21 | Fixed the side that was wrong: `collectEntries` returns milliseconds | `ACCEPTED`, first try |
| `feature-review-1` | Opus | 62.7 s | 6 | $0.64 | Confirmed the fix, and proved two older bugs in `toMarkdown` | `ACCEPTED`, first try |
| `feature-code-2` | Sonnet | 36.9 s | 4 | $0.22 | Fixed both with one helper | `ACCEPTED`, first try |
| `feature-review-2` | Opus | 61.7 s | 7 | $0.64 | Pass | `ACCEPTED`, first try |

- **The fix round wasn't planned.** A command with a line break split its table row in two. This was a real mistake in the scripted code, which the scripted review had let through. The shell integration does send such commands. The second bug, a `|` in the name of a terminal, is debatable: R3 asks to escape it only in the command, but the table breaks.
- So the review of the `feature` ticket is a second look at merged tickets. Here that was useful. It can also bring up old bugs late, and they use up the fix rounds of this ticket.

### Scenario 3: stuck, and trying again

| Job | Model | Time | Calls | Cost | What happened | Answer of the script |
|---|---|---|---|---|---|---|
| `position-code-1` | Sonnet | 16.3 s | 4 | $0.17 | Read the test, saw the contradiction, used `stuck`. Wrote no code | `Noted.`, then `STOPPED` |
| *user* | | | | | `accept` | `PROBLEM: Ticket position is not a stopped ticket with submitted code.` |
| *user* | | | | | `retry`: "The rule R4 is right [...] The test is wrong there." | `START` |
| `position-code-2` | Sonnet | 31.2 s | 5 | $0.21 | Wrote correct code, 87 of 88 tests pass, `stuck` again | `PROBLEM: [...] fails`, `Noted.`, then `STOPPED` |
| *user* | | | | | `accept` | the same `PROBLEM` |
| *user* | | | | | Corrected the locked test by hand in the run folder, then `retry` | `START` |
| `position-code-3` | Sonnet | 30.6 s | 4 | $0.19 | Wrote the code again, and four tests of its own | `ACCEPTED`, first try |
| `position-review-1` | Opus | 45.7 s | 6 | $0.49 | Pass | `PROBLEM: Missing file: .../reports/position-review-1.md`, then `ACCEPTED` |

- **The coder obeyed both times.** It didn't edit the test, and didn't write a special case for 0. Its reason named the test, the rule and both values, so a user could decide from it alone.
- **The first `retry` was a dead end.** It is what the `STOPPED` text offers. It cost a second agent, $0.21, and brought the run back to the same place.

## Weak points found in the factory

Found in the live runs, or there first and then confirmed with a scripted run. Nothing was changed in this experiment.

| | Weak point | Effect | Seen |
|---|---|---|---|
| 1 | **`retry` can't correct a locked test.** The answer reaches the coder only as text, and the old test stays locked | If the test is wrong, the ticket can't be finished with the factory's commands. Someone has to edit `suites/<ticket>/` in the run folder, which no skill mentions | live |
| 2 | **Code is lost when a coder is stuck.** `stuck` doesn't record the commit | Correct code was written twice, and `accept` refuses it | live |
| 3 | **The user's decision is lost after a fix round.** The next problem overwrites it | After `retry`, the next coder and reviewer see the decision. After one proven bug, neither the coder nor the reviewer does. The ticket may still say the opposite | scripted |
| 4 | **Ticket tests are no longer locked in the `feature` ticket.** It may change every file of every ticket, and plans often list their tests there. Only the feature tests are locked | In both attempts the coder added tests to files that were locked before. Harmless here, but a scripted coder that emptied such a file was `ACCEPTED` | live, then scripted |
| 5 | **The `feature` ticket has no rules.** Its text is only "Make the feature tests pass" | Both reviewers searched the run folder for the plan, and reviewed against what they found there. A coder can't know if a fix breaks a rule of a ticket | live |
| 6 | **The `STOPPED` text always offers `accept`**, also when there is no code | A command that can only fail | live |
| 7 | **`begin` prints a path in `reports/`, but the folder doesn't exist** before the first report | One failed attempt for the first reviewer of a run | live, twice |
| 8 | **The skills say to read `AGENTS.md` and `GLOSSARY.md`**, which this project doesn't have | Nearly every agent looked for them, and several reported it. Harmless | live |

## Cost

These are API list prices, calculated from the tokens in the agents' logs. Per million tokens, Opus 5.6 costs $4 in and $20 out, Sonnet 5.6 $2 and $10. Reading from the cache costs $0.20 and $0.10. The models ran on a subscription.

| Role | Model | Agents | Calls | Cost | Time |
|---|---|---|---|---|---|
| Coders | Sonnet | 6 | 26 | $1.19 | 188.1 s |
| Reviewers | Opus | 5 | 28 | $2.70 | 243.7 s |
| **Total** | | **11** | **54** | **$3.88** | **431.9 s** |

- **These agents wrote to a cache that lasts an hour**, at twice the input price. Those of the earlier experiments used the five-minute cache, at 1.25 times. At that price the total would be $2.79. Use that number to compare.
- Most of the cost is the starting prompt: between 35,000 and 59,000 tokens were written to the cache per agent, for small changes.
- The thrown-out attempt cost another $2.70, with the five-minute cache. The scripted steps cost nothing. The test agents for the leak aren't counted.
- Times of agents go from the first to the last entry in their logs. Times by the clock also include the script and the starts by hand.

## Limits

- **One run per scenario.** That a coder stopped twice out of two doesn't say how often it would.
- **The mistakes were made to be found.** The bug in scenario 1 sits in 42 lines with six numbered rules, and the contradiction in scenario 3 is between two plain examples. Larger or vaguer tickets are harder.
- The same agent wrote the plans, the mistakes, the reference and this report, and played the dispatcher and the user.
- The reviewers of scenario 2 could see in the run folder that the earlier jobs had taken no time and were marked as scripted. The name of the branch of this repository was also visible to all agents, and contains "retry-live-fix-round".
- **Not tested live:** a second fix round, stopping after two, a successful `accept`, agents that end without handing in, merge conflicts, a stuck test writer, and a real dispatcher that has to explain a stop to a user.
- The cheaper coders on the factory's list weren't tried. They may be less careful about `stuck`.
- **Experiments 004, 006 and 007 have the same leak.** In their logs, all 17 agents of 004, 32 of 34 of 006 and all 3 of 007 were given the brief of their own experiment. 005 doesn't have it. In the rerun of 004 the brief named some of the tricky cases of the hidden check, in 006 it listed kinds of edge cases, and in 007 it said that 15 planted bugs would score the tests. These reports say that no agent looked at the check. That is true for their commands, but the agents knew that there was one, and partly what it asks. The arms of an experiment got the same brief, so the comparisons suffer less than the absolute scores. How much it changed can't be told without running them again.

## Learned

- **The three ways to recover work.** Live agents used `submit`, proofs and `stuck` as the skills describe, and every run ended with a correct feature.
- **Proofs are a good way to hand over a bug.** Each coder fixed the cause in one round.
- **The weak part is the user's decision.** The factory can carry it to the next coder, but can't apply it to a test, and forgets it after one more round.
- **Check what an agent can see before trusting a blind test.** It took one cheap question to find out.

## Next

1. Let `retry` replace a locked test, for example with a file the user has approved, and say in the `STOPPED` text when that is needed.
2. Keep the user's decisions with the ticket, and show them to every later coder and reviewer.
3. Record the commit in `stuck`, so that the next coder can continue and `accept` works.
4. In the `feature` ticket, lock the tests of all tickets and print the texts of all tickets.
5. Create `reports/` at the start, and offer `accept` only when there is code.
6. Start the agents of future experiments with `delegate_task`, and repeat the arms of 004, 006 and 007 that matter for a decision.
