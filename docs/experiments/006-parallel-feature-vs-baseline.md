# 006: Parallel tickets fit together and save time, but one agent was still 6 to 10 times faster

**Date:** 2027-01-02 · **Factory:** `da1925d` · **Runs:** one per arm and one trial of the single agent, so this is a case study and not a benchmark

## Question

Does it save time to split a larger feature into tickets and build three of them at once? Do the parts fit together? And is the result better than that of one agent alone, with or without the plan checker?

## Task

Task 3 of the [benchmark suite](004-benchmark-suite.md): a History panel for the terminals in [dsh-web-terminal](https://github.com/Nikodem5/dsh-web-terminal) at `52771d4`. It lists the commands of all open terminals, with a filter, a summary, and an export as Markdown or JSON that hides secrets. There are four tickets: `foundation` first, then `filter`, `summary` and `export` at the same time.

## Method

| | Arm A | Arm B | Arm C |
|---|---|---|---|
| | One agent | Factory | Factory with plan checker |
| Gets | The task text | A plan with four tickets | The same plan, changed after the check |
| Agents | Opus | Test writer (Opus), coders (Sonnet), reviewers (Opus) | The same, and a plan checker (Opus) |

- **Order:** trial, A, planner, B, C. The arms never overlapped. Inside B and C, the three tickets ran at the same time, as the factory's script scheduled them.
- All models are Claude 5.6 at medium effort. Each agent started fresh, in its own clone or worktree. Finished arms were moved away before the next one began. A search through the agents' commands found none that looked at the check, at this repository's docs or at another arm.
- **The plan** came from a new Opus planner that never saw the check. It got the four tickets of the suite. There was no user, so it took its own recommended answers. The same planner changed the plan for C after the plan check.
- The factory's script decided every step, with `github: false` and its own temporary home folder. Its agents were started by hand as subagents, not by the dispatcher in T3 Code. In the parallel part, a small helper agent per ticket started that ticket's coder and reviewer. The script's commands still ran one at a time, as with one dispatcher.
- **Times** of agents come from their logs, times of script steps from a clock around each command.

### The check

It opens the real Terminals page in jsdom, sends terminal output to it, and reads and uses the panel like a user.

- **102 cases:** list 30, filter 14, summary 10, export 24, the parts together 7, docs 3, and 14 harder ones. Of these, 73 are edge cases, such as an empty history, equal names, commands in the same millisecond, backticks and `|` in the export, or a terminal that closes while the panel is open. The project before the change passes none.
- **Can it fail?** 20 deliberate mistakes were put into the trial's result. It caught 19. The last one, a missing `⏎` mark for line breaks, does no real harm: the break becomes a blank.
- **Trial:** a single agent passed 101 of the 102 cases. Its one failure was a backslash before `|`, which breaks the Markdown table. **So it was clear before the arms ran that one good agent can nearly pass the check.**
- **Two parts changed after the first look at B.** B first got 80, because the script that reads the Markdown export knew tables and lists, but not B's one code block per command. That was a fault of the check. The case for the README also split the text wrongly. Both were corrected, no expected result of another case changed, and the same final version then ran on every arm, the trial and the project before.

The project has no type check. `tsc` checked the browser code before and after, and only new errors counted.

## Result

| | A: one agent | B: factory | C: factory with plan checker | Project before |
|---|---|---|---|---|
| **Hidden check, 102 cases** | **102** | **102** | **102** | 0 |
| Edge cases among them, 73 | 73 | 73 | 73 | 0 |
| New type errors | 0 | 0 | 0 | (16 old ones) |
| Full test run | pass, 1,092 | pass, 1,215 | pass, 1,179 | pass, 1,081 |
| Fix rounds | none | 2 | 1 | |
| Tickets that worked alone but not together | | 0 | 0 | |
| Merge conflicts | | 0 | 0 | |
| **Time after approval** | **8.4 min** | **83.4 min** | **49.9 min** | |
| With the planner | 8.4 min | 88.5 min | 55.0 min | |
| **Cost** | **$2.50** | **$12.02** | **$11.35** | |
| With the planner | $2.50 | $14.32 | $13.64 | |
| Agents, without the planner | 1 | 13 | 12 | |
| Model calls, with the planner | 14 | 114 | 106 | |
| Lines of code, added and removed | 484, 6 | 641, 4 | 679, 7 | |
| Lines of tests added | 276 | 2,364 | 1,829 | |

For C, time and cost include the plan check and the change of the plan, although they come before the approval. **B lost about 20 minutes to one hanging command**, so most of the gap between B and C is chance.

### What the check didn't ask

These nine questions came up during the runs, in the reports of agents, reviewers and the plan checker. They were tested with a small script afterwards and are **not scored**. Several are findings of the factory itself, so they favor B and above all C.

| | Trial | A | B | C |
|---|---|---|---|---|
| Choosing a command in a minimized terminal gives it the keyboard | yes | **no** | yes | yes |
| The same while a full-screen program runs | **no** | **no** | yes | yes |
| Closing the panel gives the keyboard back to the terminal | yes | yes | **no** | yes |
| No invented times after a reconnect | **no** | yes | yes | yes |
| A command stops running when its shell has ended | yes | yes | yes | yes |
| Never shows `1m 60s` | **no** | yes | **no** | yes |
| Finds a word that ends in a Greek Σ | **no** | **no** | yes | yes |
| Hides a secret in a terminal's name in the export | yes | yes | yes | yes |
| Terminals with the same name can be told apart | **no** | **no** | yes | yes |
| **Yes** | **4** | **5** | **7** | **9** |

A tenth question, whether the filter survives a visit to another page, is left out. Its script may not have closed the page for real.

These are small things, but a user would notice some of them: in A, same-named terminals look the same in the list.

### Time per step

Start and end are in UTC.

| Step | B start | B end | B seconds | C start | C end | C seconds |
|---|---|---|---|---|---|---|
| Plan check | | | | 02:51:56 | 02:54:54 | 177.6 |
| Planner changes the plan | | | | 02:55:03 | 02:55:57 | 54.1 |
| `start`: setup and first full run | 01:22:42 | 01:23:51 | 68.9 | 02:56:12 | 02:57:21 | 69.6 |
| Test writer | 01:23:59 | 01:55:20 | 1,880.8 | 02:57:22 | 03:15:54 | 1,112.2 |
| Foundation: coder | 01:55:28 | 02:20:14 | 1,486.1 | 03:16:03 | 03:20:48 | 285.1 |
| Foundation: reviewer | 02:20:22 | 02:23:21 | 179.5 | 03:20:54 | 03:24:35 | 220.9 |
| Foundation: coder, fix round | 02:23:27 | 02:26:28 | 180.7 | | | |
| Foundation: reviewer again | 02:26:34 | 02:28:55 | 141.4 | | | |
| Foundation: merge, with a full run | 02:29:08 | 02:30:16 | 68.2 | 03:24:46 | 03:25:53 | 68.0 |
| **Three tickets in parallel**, with merges and feature tests | 02:30:16 | 02:46:52 | 996 | 03:25:53 | 03:42:41 | 1,008 |
| **Total** | | | **5,002** | | | **2,996** |

| Step of the others | Start | End | Seconds |
|---|---|---|---|
| Trial: the single agent | 00:52:23 | 00:59:29 | 425.6 |
| A: the single agent | 01:07:11 | 01:15:32 | 501.0 |
| Planner, for B and C | 01:17:26 | 01:22:32 | 305.6 |

- The totals leave out the pauses in which the next agent was started by hand, about 50 s in each arm. By the clock, B took 84.2 min and C 50.8 min from the first step to the last.
- **The hang in B:** the coder of the foundation began a command with `cat > /dev/null`, which waited for input until the limit of 10 minutes. Then it waited another 583 s for the output of the same command. Without that, B would have taken about 64 minutes.
- **The test writer took 38% of B and 37% of C.** As in 005, it tried its tests against many broken versions of its own solution, about 55 in B and 65 in C, one after another.

### What running in parallel saved

| Ticket | Step | B start | B end | B seconds | C start | C end | C seconds |
|---|---|---|---|---|---|---|---|
| `filter` | coder | 02:30:35 | 02:35:48 | 313 | 03:26:01 | 03:31:21 | 320 |
| | reviewer | 02:35:53 | 02:39:06 | 193 | 03:31:27 | 03:34:27 | 180 |
| | coder, fix round | 02:40:51 | 02:43:35 | 164 | 03:36:31 | 03:39:16 | 165 |
| | reviewer again | 02:43:41 | 02:45:37 | 116 | 03:39:22 | 03:41:24 | 122 |
| | merge, feature tests | 02:45:38 | 02:46:52 | 73.9 | 03:41:26 | 03:42:41 | 75.4 |
| `summary` | coder | 02:30:34 | 02:35:46 | 312 | 03:26:01 | 03:31:15 | 314 |
| | reviewer | 02:35:52 | 02:38:08 | 136 | 03:31:21 | 03:34:02 | 161 |
| | merge | 02:38:10 | 02:39:39 | 88.6 | 03:34:04 | 03:35:19 | 74.6 |
| `export` | coder | 02:30:34 | 02:35:58 | 324 | 03:26:01 | 03:31:39 | 338 |
| | reviewer | 02:36:03 | 02:39:31 | 208 | 03:31:45 | 03:34:51 | 186 |
| | merge | 02:39:39 | 02:40:47 | 68.1 | 03:35:19 | 03:36:28 | 68.9 |

| | B | C |
|---|---|---|
| Sum of the agents | 1,766 s | 1,786 s |
| Sum of the merges | 231 s | 219 s |
| **Sum of both** | **1,997 s** | **2,005 s** |
| **Time by the clock** | **996 s** | **1,008 s** |
| **Speedup of the three tickets** | **2.0×** | **2.0×** |
| Speedup of the whole run | 1.20× | 1.33× |
| *Estimate without the slowdown:* three tickets | about 1.5× | about 1.5× |
| *Estimate without the slowdown:* whole run | about 1.1× | about 1.2× |

- **The plain number flatters the factory.** Three full test runs at once made each of them slower: up to 132 s instead of about 70 s. This adds to the sum of the agents, but would not happen one after another. The estimate takes off the extra time of these commands, about 464 s in B and 500 s in C.
- **Why not 3×?** The filter ticket needed a fix round, and its own steps alone took about 860 s. With that, 2.3× was the most that could be reached. The merges also wait for each other: while one ran its full test, the fix round of another ticket couldn't start.
- **The parallel part was only 20% of B and 34% of C.** The test writer and the foundation come before it and can't be split.

### What the plan checker changed

Its verdict was "issues", with seven findings. The planner changed the plan for six and accepted one in writing. **For the first time in this series it gave the user something:**

- It found that a minimized terminal doesn't get the keyboard. In B, the reviewer of the foundation found the same bug later, which took a fix round of about 5.5 minutes and $1.06.
- C also gives the keyboard back when the panel closes, and never shows `1m 60s`. B does neither.

The check and the change of the plan cost $3.02 and 3.9 minutes. That is more than the fix round it saved. What remains for the price is a slightly better panel.

In both arms the reviewer of the filter found the same small bug, with the Greek Σ, and both spent a fix round on it: $0.55 in B and $0.60 in C.

## Cost

| Role | Model | A | B | C |
|---|---|---|---|---|
| Single agent | Opus | $2.50 | | |
| Plan checker | Opus | | | $1.39 |
| Planner changes the plan | Opus | | | $1.63 |
| Test writer | Opus | | $5.74 | $3.83 |
| Foundation: coder | Sonnet | | $1.65 | $0.68 |
| Foundation: reviewer | Opus | | $1.87 | $1.14 |
| `filter`: coder and reviewer, two rounds | both | | $1.38 | $1.27 |
| `summary`: coder and reviewer | both | | $0.62 | $0.66 |
| `export`: coder and reviewer | both | | $0.77 | $0.74 |
| **Total** | | **$2.50** | **$12.02** | **$11.35** |
| Planner, same plan for both | Opus | | $2.30 | $2.30 |

These are API list prices, calculated from the tokens in the agents' logs. Per million tokens, Opus 5.6 costs $4 in and $20 out, Sonnet 5.6 $2 and $10. Reading from the cache costs $0.20 and $0.10, writing to it 1.25 times the input price. The models ran on a subscription. The trial cost $2.40. Totals are added before rounding.

- The dispatcher is missing. The helper agents that stood in for it in the parallel part cost another $0.67 in B and $0.65 in C.
- **The three parallel tickets are the cheap part:** $2.77 in B and $2.67 in C. The test writer alone cost more than arm A in both.

## Limits

- One run per arm, and two of the single agent if the trial counts. Equal scores show that all arms can do this task, not that they are equally safe.
- **The check doesn't separate the arms.** This was foreseeable from the trial, and the 14 harder cases didn't help.
- The author of the check also started the agents, had seen the trial when the harder cases were added, and corrected the check after B had run.
- The nine extra questions are biased, because the factory's own agents raised many of them. Nobody looked equally hard for weak points that only the factory has.
- **B against C is mostly luck.** The hang, the length of the test writer's loops and one fix round decide the difference in time. Only the last has to do with the plan check.
- The estimate of the slowdown is rough. It assumes that each slow command would have taken as long as one alone.
- It wasn't tested how many later mistakes each arm's own tests would catch. Experiment 005 did that. The factory wrote 7 to 9 times as many lines of tests, and this report can't say what they are worth.
- The planner was given the four tickets. A planner that has to find the cut itself might do worse.
- There was no user. A real planner asks, which costs time that isn't counted here.
- The coders were Sonnet and not the first model on the factory's list, DeepSeek Flash, which would be cheaper.
- Helper agents replaced the real dispatcher, which might be slower or faster between steps.
- The processor load wasn't measured before each step. One reading before the trial showed 12%.
- Everything ran on Windows, in jsdom and not in a real browser. The limit of 10 minutes per command belongs to the program that ran the agents.

## Learned

- **One agent was enough here too**, even for the task that was made for the factory. It took 8.4 minutes and a fifth of the cost, and passed every case. In the extra questions it was weaker.
- **Splitting works.** No conflicts, no failed merge, and the feature tests passed the first time, twice. One file per ticket and placeholders in the foundation were enough.
- **Splitting doesn't make the factory fast.** Even if the three tickets had taken no time at all, B would have needed 67 minutes and C 33. The time is in the steps before them.
- **The plan checker can pay off on a larger plan.** In 004 and 005, with one ticket each, it changed nothing for the user.
- **Hanging commands and the test writer's loops are still the largest waste**, as in 005.

## Next

1. Give the test writer a limit for its broken versions, and every command a short time limit. This would save more than more coders could.
2. Let the coders and reviewers of parallel tickets run only the tests near their change. The merge does the full run anyway.
3. Don't let a merge block the start of the next agent.
4. Find out where the factory wins. All three tasks were small enough for one agent. The next one should be too large for that, or too vague.
