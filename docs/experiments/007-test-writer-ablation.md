# 007: Without the throwaway solution, the test writer was 42% faster and its tests caught the same 15 bugs

**Date:** 2027-01-02 · **Factory:** `33c7907` · **Runs:** one per arm, so this is a case study and not a benchmark

## Question

The test writer took the most time in most of the earlier runs, up to 31 minutes in [006](006-parallel-feature-vs-baseline.md). Its instructions tell it to write a throwaway solution, run its tests against it, and then break it once per rule. Is that step worth its time? And could the cheaper Sonnet write the tests? What must not get worse: tests that reject a correct solution, and bugs that the tests don't catch.

## Task

A part of task 3 of the [benchmark suite](004-benchmark-suite.md), in [dsh-web-terminal](https://github.com/Nikodem5/dsh-web-terminal) at `52771d4`: the model behind a command history for the terminals, without its panel. Two tickets with 12 rules:

| Ticket | Rules |
|---|---|
| `history`: collect and filter | R1 which commands count, R2 order, also in the same millisecond, R3 numbers for terminals with the same name, R4 closed terminals, R5 to R7 the three filters |
| `export`: Markdown and JSON | R8 JSON, R9 Markdown table, R10 escaping, R11 hiding secrets, R12 the empty list |

The tests for `history` have to drive real terminals with shell sequences. The ones for `export` only call functions.

## Method

| | Arm 1 | Arm 2 | Arm 3 |
|---|---|---|---|
| | Current | Lean Opus | Lean Sonnet |
| Model, medium effort | Opus 5.6 | Opus 5.6 | Sonnet 5.6 |
| Instructions | `factory-tests` as it is | Without "Test your tests" | As arm 2 |

- In arms 2 and 3, the section was replaced by: write the tests directly from the tickets and the existing code, no solution, not even a temporary one. Everything else was the same, word for word.
- Every arm had its own clone, its own temporary factory home and the same plan, with `github: false`. The factory's script gave out the job and accepted the tests. It checks that each suite fails on the unchanged project. The agents were started by hand as subagents, not by the dispatcher.
- **Order:** 1, 2, 3, one at a time. Nothing else of the experiment ran meanwhile, and the scoring came after the last arm. The processor load before each arm was 0, 14 and 1%.
- A search through the agents' commands found none that looked at the scoring, at this repository's docs or at another arm.

### The scoring

Written before any arm ran:

- **False failures:** a reference solution for all 12 rules. A test that fails on it is wrong.
- **15 planted bugs**, one or two per rule, put into the reference one at a time. A bug is caught if a test fails that passes on the reference.
- Before the arms ran, a small check written for the scoring confirmed that the reference follows the rules and that all 15 bugs can be seen from outside.

Added **after** the arms had run, because the first scoring couldn't separate them:

- **A second solution:** the throwaway solution of arm 1, taken from its log.
- **15 subtler bugs**, scored separately. They were written with arm 1's own list of bugs and the names of all tests already known, and some are the same as on that list. **So this set favors arm 1.**

## Result

| | 1: current | 2: lean Opus | 3: lean Sonnet |
|---|---|---|---|
| **Time** | **285 s** | **165 s** | **93 s** |
| **Cost** | **$1.04** | **$0.88** | **$0.44** |
| Model calls | 7 | 7 | 7 |
| Output tokens | 20,436 | 19,211 | 13,791 |
| Tests | 40 | 43 | 32 |
| Lines of tests | 564 | 576 | 467 |
| **False failures, reference** | **0** | **0** | **0** |
| False failures, second solution | 0 (its own) | 0 | 0 |
| **Planted bugs caught** | **15 of 15** | **15 of 15** | **15 of 15** |
| *Added later, favors arm 1:* subtler bugs caught | 15 of 15 | 13 of 15 | 10 of 15 |

Compared with arm 1, arm 2 took 42% less time and cost 16% less. Arm 3 took 67% less time and cost 58% less.

### What the throwaway solution found: nothing

- All 40 tests of arm 1 passed on its solution the first time. **Not one test was changed afterwards.** What it handed in is its first draft.
- It then tried 31 broken versions, one after another. Its tests caught 30, and the last one didn't change any behavior. This one command, with the final `submit`, took 114 s, 40% of the whole run. Without it, arm 1 would have taken about as long as arm 2.
- The step is cheap in money, because the loop runs without the model. Writing the solution cost some output tokens, and that is most of what it can save.

### What the lean arms did instead

Arm 2 looked for cheap certainty on its own. It ran the existing `redact` on its example secrets, and it checked with the existing `blocks.ts` that its helper really produces the blocks it expects. Together this took under 10 seconds of run time. Arm 3 only ran `submit`.

### The planted bugs

Every arm caught all of them.

| Bug | Rule | What is wrong |
|---|---|---|
| M01 | R1 | Running commands are missing |
| M02 | R1 | A command of only blanks is listed |
| M03 | R2 | Same millisecond, same terminal: the earlier command comes first |
| M04 | R2 | Same millisecond, different terminals: the window list is read backwards |
| M05 | R3 | Terminals without commands don't count for the numbers |
| M06 | R4 | A name keeps its number after the other terminal was closed |
| M07 | R5 | The text must occur as one phrase |
| M08 | R6 | "Failed only" ignores the chosen terminal |
| M09 | R7 | An unknown exit code counts as failed |
| M10 | R8 | A running command gets a duration in the JSON |
| M11 | R9 | An unknown exit code is shown as `-` and not `?` |
| M12 | R10 | A backslash isn't escaped |
| M13 | R10 | A Windows line break leaves its `\r` behind |
| M14 | R11 | A secret in the folder stays visible in the Markdown |
| M15 | R12 | Without entries, the Markdown is a table without rows |

### The subtler bugs

| Bug | Rule | What is wrong | 1 | 2 | 3 |
|---|---|---|---|---|---|
| N01 | R2 | Sorted by end time | yes | yes | yes |
| N02 | R3 | The saved title instead of the shown name | yes | yes | yes |
| N03 | R3 | The number is the place in the window list | yes | yes | yes |
| N04 | R1 | The command is trimmed | yes | yes | yes |
| N05 | R1 | A command that is typed but hasn't started is listed | yes | **no** | **no** |
| N06 | R4 | Collecting reverses the terminal's own list | yes | **no** | **no** |
| N07 | R5 | Words are used as patterns | yes | yes | **no** |
| N08 | R5 | The terminal name is searched too | yes | yes | yes |
| N09 | R7 | A negative exit code isn't a failure | yes | yes | yes |
| N10 | R8 | Exit code 0 becomes `null` in the JSON | yes | yes | yes |
| N11 | R9 | A duration of 0 ms is shown as `-` | yes | yes | **no** |
| N12 | R10 | Several line breaks become one mark | yes | yes | yes |
| N13 | R10 | The folder isn't escaped | yes | yes | yes |
| N14 | R11 | Secrets are hidden only after escaping | yes | yes | yes |
| N15 | R11 | Secrets are hidden in the finished JSON, which can break it | yes | yes | **no** |

Arm 1 had its tests for N05 and N06 in the first draft, before it ran anything. So running the loop didn't produce them. Knowing that the loop would come may have made it think of more cases, or it was chance. One run can't tell.

## Cost

These are API list prices, calculated from the tokens in the agents' logs. Per million tokens, Opus 5.6 costs $4 in and $20 out, Sonnet 5.6 $2 and $10. Reading from the cache costs $0.20 and $0.10, writing to it 1.25 times the input price. The models ran on a subscription.

Times are those of the program that ran the agents, from start to report. They include `begin`, which installs the project in about 5 s.

## Limits

- **One run per arm.** In 006, the same test writer took 1,881 s in one arm and 1,112 s in the other. The 114 s of the loop are a direct measurement. The rest of the difference between the arms may be chance.
- **The planted bugs were too easy to separate the arms.** 15 of 15 three times says that all arms cover the rules, not that they are equally good.
- **The subtler bugs are biased** towards arm 1, as described above. The gap between arms 2 and 3 is less affected, because both had the same instructions, but it is still one run each.
- **This task is kind to a test writer without a solution.** The plan gave exact names, types and texts, and there was no panel. Tests that click through a page depend on more guesses, and there a throwaway solution might find wrong tests. Here there were none to find.
- **The test writer was much faster here than in 006**, 5 minutes instead of 19 to 31. The plan was smaller, and there was nothing to render. The `verify` commands were also cut down to the build and three test files. How much time the change saves on a large plan wasn't measured.
- The same agent wrote the plan, the reference, the bugs and this report. The plan is unusually clear for that reason. An unclear plan could cause false failures that didn't show up here.
- Two correct solutions are not all correct solutions. The tests might still reject a third one.
- No coder worked with these tests. Whether they lead to better code or fewer fix rounds wasn't measured.
- The earlier runs wrote their own plans and had other tasks, so their times can't be compared directly with these.

## Learned

- **The loop checked tests that were already right.** It cost 40% of the time and changed nothing.
- **The step that is worth keeping is smaller:** run the helpers and the expected values against code that already exists. Arm 2 did this unasked.
- **Sonnet is good enough for the rules, but weaker at the edges.** Half the price of lean Opus, and no wrong test. But it missed three subtler bugs that lean Opus caught, and none the other way round.

## Next

1. **Drop the throwaway solution and the broken versions from `factory-tests`.** Put one sentence in their place: check your helpers and expected values against code that already exists. This report doesn't change the skill yet.
2. **Keep Opus as the test writer.** Sonnet would save another $0.44 and 72 s per run here. That is little compared with one fix round, which cost $0.55 to $1.06 in 006, and the tests decide what "done" means.
3. **Measure false failures on a task with a page** before relying on this for features with a UI. If lean tests reject correct solutions there, bring back the solution but not the broken versions: here, running all tests against it once took about 5 s.
4. Repeat arms 2 and 3 a few times, with bugs written by someone who hasn't seen any tests, before deciding on Sonnet for good.
