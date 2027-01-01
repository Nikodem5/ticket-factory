# 004: For a small change, one agent was seven times faster than the factory and about as good

**Date:** 2027-01-01 · **Factory:** `da1925d` · **Runs:** one per arm, so this is a case study and not a benchmark

This is a rerun with one arm at a time. It replaces the [pilot](#the-pilot), whose arms overlapped and slowed each other down.

## Question

Is the factory worth it for a small change, compared with one agent alone? And does the plan checker make the result better?

## Task

Task 1 of the [benchmark suite](004-benchmark-suite.md): quick open in [dsh-web-terminal](https://github.com/Nikodem5/dsh-web-terminal) at `52771d4` accepts `app.ts:42:7` and goes to that line and column. One ticket, about 20 lines of code.

## Method

| | Arm A | Arm B | Arm C |
|---|---|---|---|
| | One agent | Factory | Factory with plan checker |
| Gets | The task text | A plan with 8 rules | The same plan, changed after the check |
| Agents | Opus | Test writer (Opus), coder (Sonnet), reviewer (Opus) | The same, and a plan checker (Opus) |

- **Order:** A, then the planner, B and C. Only one agent or test run was active at any time. The processor load was 2 to 15% before each script step.
- All models are Claude 5.6 at medium effort. Each agent started fresh, in its own clone or worktree. A search through their commands found none that looked at the check or, for A, B and C, at another arm.
- **The plan** came from a new Opus planner that never saw the check or the pilot. There was no user, so it took its own recommended answers. The same planner then changed the plan for C, only because of the checker's findings.
- The factory's script decided every step, with `github: false`. Its agents were started by hand as subagents, not by the dispatcher in T3 Code.
- **The check** was written before any arm ran, and the same file ran against all three results. It goes through the real page in jsdom: the 20 cases of the suite, the 6 extra cases of the pilot, and 8 new tricky ones. The pilot's script wasn't kept, so this one was rebuilt from its description.
- **Times** of agents come from their logs, times of script steps from a clock around each command.

## Result

| | A: one agent | B: factory | C: factory with plan checker | Project before |
|---|---|---|---|---|
| The check, 20 cases | 20 | 20 | 20 | 6 |
| Extra cases, 6 | 3 | 4 | 4 | 2 |
| Tricky cases, 8 | 8 | 8 | 8 | 5 |
| Full test run | pass | pass | pass | pass |
| Fix rounds | none | 0 | 0 | |
| **Time after approval** | **2.1 min** | **14.9 min** | **14.1 min** | |
| With the planner | 2.1 min | 16.7 min | 15.9 min | |
| **Cost** | **$0.81** | **$1.53** | **$2.68** | |
| With the planner | $0.81 | $2.26 | $3.41 | |
| Agents, without the planner | 1 | 3 | 4 | |
| Model calls, with the planner | 8 | 29 | 39 | |
| Lines of code, added and removed | 19 | 24 | 24 | |
| Lines of tests added | 58 | 367 | 386 | |

For C, "time after approval" also includes the plan check and the change of the plan, although they come before the approval. Its cost includes both too.

### The cases that tell the arms apart

| Case | A | B | C |
|---|---|---|---|
| E1. A space inside the position, `app.ts: 42` | **finds nothing** | right | right |
| E2. `app.ts:42:7:`, as compilers print it | right | right | right |
| E3. `:42` without a name finds nothing, as before | right | right | right |
| E4. Choose the second file, then type `:42` | first file opens | first file opens | first file opens |
| E5. Line or column 0 | right | right | right |
| E6. A file named `log:42` next to one named `log` | opens `log` | opens `log` | opens `log` |
| T1. `C:\foo.ts:10:2` lists the same as `C:\foo.ts` | right | right | right |
| T2. `src\app.ts:42:7` lists the same as `src\app.ts` | right | right | right |
| T3, T4. `app.ts:-5` and `app.ts:42:-7` find nothing, as before | right | right | right |
| T5. A space in the file name, `docs/my notes.md:12:3` | right | right | right |
| T6. Leading zeros, `app.ts:007` | right | right | right |
| T7. A line number with 20 digits | right | right | right |
| T8. `:` alone finds nothing, as before | right | right | right |

- **B and C behave the same in all 34 cases.** Their code differs only in names and in how one pattern is written.
- **E1 is the only difference between A and the factory.** The planner noticed that quick open ignores spaces and made it a rule.
- **E4 and E6 fail everywhere.** The plan puts both out of scope, in writing. E4 is a convenience that the task doesn't ask for. E6 is a small step back from today, which the task forbids. Arm A named E6 in its report, as a known limit.
- Not scored, because the task leaves it open: `app.ts:42::`, `app.ts::`, `app.ts(42,7)`, `app.ts:42:7:9` and text after the position find nothing in all three arms.

### Time per step

Start and end are in UTC.

| Step | B start | B end | B seconds | C start | C end | C seconds |
|---|---|---|---|---|---|---|
| Plan check | | | | 21:58:35 | 22:00:00 | 85.4 |
| Planner changes the plan | | | | 22:00:05 | 22:00:28 | 23.2 |
| `start`: setup and first full run | 21:42:37 | 21:43:46 | 68.8 | 22:00:36 | 22:01:46 | 70.6 |
| Test writer | 21:43:56 | 21:51:10 | 433.6 | 22:01:51 | 22:06:52 | 300.9 |
| Coder | 21:51:20 | 21:54:48 | 208.6 | 22:07:02 | 22:10:09 | 186.9 |
| Reviewer | 21:54:57 | 21:56:54 | 116.3 | 22:10:18 | 22:12:08 | 110.8 |
| Merge, with a full run | 21:57:02 | 21:58:07 | 65 | 22:12:23 | 22:13:28 | 65 |
| Feature tests | 21:58:07 | 21:58:11 | 4 | 22:13:28 | 22:13:32 | 4 |
| Other script steps | | | 0.9 | | | 1.4 |
| **Total** | | | **897** | | | **848** |

| Step of the others | Start | End | Seconds |
|---|---|---|---|
| A: the single agent | 21:37:17 | 21:39:21 | 124.4 |
| A: full run afterwards, as part of the measurement | 21:39:27 | 21:40:28 | 60.7 |
| Planner, for B and C | 21:40:46 | 21:42:29 | 102.9 |

- The totals leave out the pauses in which the next agent was started by hand: 37 s in B and 50 s in C.
- **Six full test runs take about six minutes of B, and the same of C:** `start`, test writer, coder (2), reviewer and merge. Arm A ran the tests of the code editor and the root, but not those of the terminal package. With a full run added, it takes 3.1 minutes.
- **The test writer is the slowest step:** half of B, a third of C. C was faster than B only because its test writer happened to be 133 s faster. That is chance, not an effect of the plan check.

### What the plan checker changed

It reported one rare finding and two notes. After a file fails to load at a position, opening it later without one still jumps there. That is how the store already works today. The planner wrote it down as an exception, together with the notes, and changed no behavior. So **C paid $1.21 and 1.8 minutes more before the start, and the user gets the same result as in B.**

The reviewer of B found the same problem in the store by reading the code. Neither reviewer found a bug.

## Cost

| Role | Model | A | B | C |
|---|---|---|---|---|
| Single agent | Opus | $0.81 | | |
| Plan checker | Opus | | | $0.69 |
| Planner changes the plan | Opus | | | $0.52 |
| Test writer | Opus | | $0.78 | $0.80 |
| Coder | Sonnet | | $0.26 | $0.24 |
| Reviewer | Opus | | $0.49 | $0.42 |
| **Total** | | **$0.81** | **$1.53** | **$2.68** |
| Planner, same plan for both | Opus | | $0.73 | $0.73 |

These are API list prices, calculated from the tokens in the agents' logs. The models ran on a subscription. The dispatcher is missing.

- A large part is the start of each agent: every one reads its instructions and the project from zero, 60,000 to 107,000 new input tokens.
- Changing the plan took 23 seconds but cost $0.52, because the planner's whole conversation was sent as new input again.

## The pilot

The first run on the same day had a plan written by the agent that also wrote the check. Its times are void. Its results were:

| | A | B | C |
|---|---|---|---|
| The check, 20 cases | 20 | 20 | 20 |
| Extra cases, 6 | 3 | 2 | 5 |
| Cost, without the planner | $0.77 | $2.39 | $2.99 |

- **A failed the same three cases in both runs.**
- **The pilot's main result didn't repeat.** There the plan caused a bug (`:42` opened the wrong file), the plan checker removed it, and C was the best arm. Here the planner handled that case by itself, and the checker had little left to find.
- So the value of the plan check depends on how good the plan is. Two runs can't say how often it pays off.

## Limits

- One run per arm. The 133 s between two test writers with almost the same job show how large the chance is.
- The author of the check had read the pilot's results, and the extra cases come from the pilot's plan checker. The planner and all other agents hadn't seen either.
- The check still can't separate the arms well: 33 of 34 cases have the same result in all arms, and only E1 differs.
- The agents shared one machine and one account. Changes in the speed of the models can't be seen.
- There was no user. A real planner asks, which costs time that isn't counted here.
- The coder was Sonnet and not the first model on the factory's list, DeepSeek Flash, which would be cheaper.
- Types were not checked this time, because the project has no type check. The real editor never ran: all tests use a stand-in.
- A small task is where a factory has the least to offer. This says nothing about tasks 2 and 3.

## Learned

- **Don't use the factory for a change this small.** It took seven times as long and, with the planner, cost almost three times as much. The user gets one more rare case.
- **The plan check isn't always worth its price.** With a careful plan for one small ticket it changed nothing that the user sees. The factory's instructions already allow skipping it then.
- **Much of the factory's time is waiting for the same tests.** Six full runs for one ticket is the easiest thing to cut, for example by skipping the run of the reviewer.
- **The plan was the useful part.** E1 came from the planner, not from the test writer, the reviewer or the plan checker.

## Next

1. Run tasks 2 and 3, one arm at a time, with a check that is harder to pass.
2. Try one run with fewer full test runs, and compare the time.
3. Consider a hint in the planner's instructions: for one small ticket, suggest a single agent.
