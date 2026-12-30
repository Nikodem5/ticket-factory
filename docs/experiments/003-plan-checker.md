# 003: Opus found the gap in the plan every time, Neon and Flash never did

**Date:** 2026-12-30 · **Factory:** not changed, this only tests an idea · **Runs:** 3 for each of 3 models, on one plan

## Question

In [experiment 002](002-first-real-feature.md) a wrong rule in the plan went through every check, because no agent checks the plan. Would a fresh agent find it before any code is written, and does it need an expensive model?

## Task

Read the plan of experiment 002 (one feature file, two tickets, 16 rules) and the project as it was before the feature. Report every rule that would give the user a wrong result.

The known gap: two participants without a name, of the same class, look the same in the output. If a message moves from one to the other, the tool says nothing changed.

## Method

- Every agent got the same instructions and a folder without the finished code, the bug report or this repository. A search through all commands found none that looked outside the folder.
- The instructions name general things to try, such as "names that appear twice". The list comes from the factory's review instructions, written before experiment 002. The reviewer had the same hint and missed the gap.
- Scoring was fixed before the first answer. A **hit** says that the change gets lost, not only that two participants can look the same.
- Every other finding was tried on the finished tool, or checked in the code and in real project files.

## Result

| Model | Found the gap | Findings per run | Different real problems, all runs | Cost per run | Time per run |
|---|---|---|---|---|---|
| Claude Opus 5.6, medium | **3 of 3** | 6 to 7 | 10 | $1.47 | under 2 min |
| Gemini 4 Neon, high | 0 of 3 | 4 to 6 | 8 | $1.63 | about 4 min |
| DeepSeek Flash, high | 0 of 3 | 2 to 4 | 4 | $0.15 | about 7 min |

All nine runs cost $9.73 at list prices.

**The checkers found much more than the known gap.** The 42 findings describe 16 different things:

| | Number |
|---|---|
| Real problems | 13 |
| Doubtful: only in odd or unconfirmed files | 2 |
| Wrong | 1 |

Eleven of the real problems give a wrong or misleading result in the finished tool. Two of them were known from experiment 002. The other nine had been missed by the tests, the reviews and the separate check after the run. Examples:

- **One `par` fragment split into two is reported as identical**, although parallel steps now run one after the other. Five of nine runs found this.
- **A class is renamed but its constructor isn't:** the tool shows a changed line in which nothing but the class name differs. Four runs found this.
- **A diagram takes the name of a deleted one:** the tool can show the wrong reference as removed. Three runs found this, one from each model.

These cases are rare. The 22 real project files used for checking contain no `par` fragment, for example.

## Limits

- One plan with one known gap. Another plan could give another order of models.
- The agent that wrote the instructions, knew the gap and judged the findings is also an Opus model. The scoring rule was fixed first, but someone else could judge single findings differently.
- Nobody knows how many problems the plan has in total, so "10 real problems" isn't a success rate.
- It isn't measured whether a planner would fix the findings well, or how much time they cost the user.

## Learned

- **A fresh reader finds what the planner missed**, even without code. Neon wrote this plan, and new Neon agents found eight real problems in it.
- **The strongest model paid off here.** Neon cost as much as Opus and found less. Flash cost a tenth and was right most of the time, but missed most of the problems.
- **False alarms were not the problem.** Only 3 of 42 findings weren't worth reading.
- **A plan check costs less than what comes after it.** One Opus run costs about a sixth of the whole run in experiment 002.

## Next

Nothing is built yet. If a plan checker joins the factory, start with one Opus run before the user approves the plan, and measure if later bugs become fewer.
