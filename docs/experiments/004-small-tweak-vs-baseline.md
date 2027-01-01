# 004: For a small change, one agent was as good as the factory for a third of the money

**Date:** 2027-01-01 · **Factory:** `da1925d` · **Runs:** one per arm, so this is a case study and not a benchmark

## Question

Is the factory worth it for a small change, compared with one agent alone? And does the plan checker make the result better?

## Task

Task 1 of the [benchmark suite](004-benchmark-suite.md): quick open in [dsh-web-terminal](https://github.com/Nikodem5/dsh-web-terminal) accepts `app.ts:42:7` and goes to that line and column. One ticket, about 20 lines of code.

## Method

| | Arm A | Arm B | Arm C |
|---|---|---|---|
| | One agent | Factory | Factory with plan checker |
| Gets | The task text | A plan with 5 rules | The same plan, changed after the check to 9 rules |
| Agents | Opus | Test writer (Opus), coder (Sonnet), reviewer (Opus) | The same, and a plan checker (Opus) |

- All models are Claude 5.6 at medium effort. Each agent started fresh, in its own clone or worktree. A search through all their commands found none that looked at another arm or at the check.
- The factory's script decided every step, with `github: false`. Its agents were started by hand, as subagents, and not by the dispatcher in T3 Code.
- **The check** has 20 cases, goes through the real page and was written before any arm ran. The project as it was passes 6.
- **Extra cases** were added after the runs, from the plan checker's findings. They are reported separately.
- There was no user to ask. The plan only put the task into rules and didn't answer what the task leaves open. After the plan check, every suggestion was taken as it was, and the one question for the user was answered with "as today".

## Result

| | A: one agent | B: factory | C: factory with plan checker |
|---|---|---|---|
| The check | 20 of 20 | 20 of 20 | 20 of 20 |
| Full test run | pass | pass | pass |
| New type errors | 0 | 0 | 0 |
| **Extra cases that go wrong**, of 6 | 3 | 4 | **1** |
| Fix rounds | none | 0 | 0 |
| Agents | 1 | 3 | 4 |
| Model calls | 7 | 24 | 30 |
| **Cost** | **$0.77** | **$2.39** | **$2.99** |
| Working time of all agents | 3 min | 32 min | 24 min |
| Lines of code, added and removed | 24 | 14 | 21 |
| Lines of tests added | 48 | 403 | 372 |

**Don't compare the times of B and C.** The arms overlapped and slowed each other down: the coder of B took 15.6 minutes, the one of C 3.7 minutes for the same kind of work. That A was much faster is clear anyway.

### What the plan checker changed

It reported six findings. All six describe something that really happens or that the plan left open:

| Finding | A | B | C |
|---|---|---|---|
| 1. A space inside the position, `app.ts: 42`, finds nothing | wrong | wrong | right |
| 2. `app.ts:42:7:`, as compilers print it | right | right | right |
| 3. `:42` without a name | finds nothing, as before | **opens the wrong file** | finds nothing, as before |
| 4. Choose the second file, then type `:42`: the first one opens | wrong | wrong | right |
| 5. Line or column 0 | right | right | right |
| 6. Rare: a file named `log:42` next to one named `log` | wrong | wrong | wrong |

- **Finding 3 is a bug that only B has.** After going back to another tab, `:42` opens the file used last, at line 42. Before the change it found nothing, and the task says that everything else stays as it is. The code follows rule R1 of the plan. The test writer listed the case as unclear, the coder mentioned it, and the reviewer wrote it down as a note. Nobody could stop it, because the plan allowed it.
- **A avoided that bug without a plan checker.** It decided by itself that there is no position without a name, and said so. So here the plan caused the bug that the plan checker then removed.
- **Findings 1 and 4 made C better than both others.** They are small conveniences. Arm A mentioned number 4 in its report, but left it.
- **Finding 6 wasn't solved.** The checker suggested to put it out of scope, and the plan did. It is a small step back from today in all three arms, although the task forbids that.
- For 2 and 5, B's coder did the right thing without a rule. The findings cost nothing but also changed nothing.

### Who found what

| Check | Found |
|---|---|
| Plan checker | 6 gaps before any code |
| Test writers | No bug. B's test writer named 3 of the same gaps, but could only leave them out of the tests |
| Reviewers | No bug in B or C. B's notes describe findings 1, 3 and 5 |
| Hidden feature tests | Nothing, they passed at once |
| The check | Nothing. It was too easy to tell the arms apart |

## Cost

| Role | Model | A | B | C |
|---|---|---|---|---|
| Single agent | Opus | $0.77 | | |
| Plan checker | Opus | | | $0.80 |
| Test writer | Opus | | $1.44 | $1.52 |
| Coder | Sonnet | | $0.44 | $0.22 |
| Reviewer | Opus | | $0.51 | $0.45 |
| **Total** | | **$0.77** | **$2.39** | **$2.99** |

These are API list prices, calculated from the tokens in the agents' logs. The models ran on a subscription. **The planner and the dispatcher are missing**, so the factory's real cost is higher.

- **The test writer alone costs twice as much as arm A.** It writes about eight times as many lines of tests, for 14 to 21 lines of code.
- **The plan checker costs as much as the whole of arm A.**

## Limits

- One run per arm. Another run could turn the small differences around, and even the bug in B might not appear again.
- The same agent, an Opus model, wrote the task, the check and the plan, changed the plan and judged the results. It knew the check when it wrote the plan. The fixed rule for changing the plan was meant to limit that, but doesn't remove it.
- The plan was written without a user. A real planner asks about cases like `:42`, so the plan of B may be worse than a normal one.
- All arms passed the whole check, so it shows only that all of them work. The difference between them comes from cases that the plan checker itself had named. That favors arm C: problems that the checker missed were not searched for.
- Times are distorted, because the arms ran partly at once. Twice, tests that had nothing to do with the change failed because of the load.
- The coder was Sonnet and not the first model on the factory's list, DeepSeek Flash, which would be cheaper.
- The project has no type check of its own. The types were checked with settings made for this experiment.
- The real editor never ran. All tests use a stand-in, and that line 0 and very large numbers are safe comes from reading the editor's code.
- A small task is where a factory has the least to offer. This says nothing about tasks 2 and 3.

## Learned

- **Don't use the factory for a change this small.** One agent gave the same result on the check, faster and for about a third of the money.
- **A plan can add bugs.** Turning a short task into rules made something official that the single agent would have questioned. So a plan that nobody checks can be worse than no plan.
- **If the factory runs, the plan check is worth its $0.80 here.** It was the only step that changed what the user gets. The test writer, the reviewer and the feature tests changed nothing in this run.
- **The reviewer and the test writer see gaps in the plan, but have nowhere to send them.** Their reports named the bug in B. The run ended with `DONE` and didn't show it.

## Next

1. Run tasks 2 and 3, one arm at a time, with a check that is harder to pass.
2. Consider showing the gaps that the test writer names to the user before coding starts. It costs nothing, because that report already exists.
3. Consider a hint in the planner's instructions: for one small ticket, suggest a single agent.
