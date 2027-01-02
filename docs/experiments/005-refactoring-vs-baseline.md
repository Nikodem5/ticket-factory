# 005: In a refactoring, one agent kept every difference too, in half the time and for a third of the price

**Date:** 2027-01-01 and 02 · **Factory:** `da1925d` · **Runs:** one per arm and one trial of the single agent, so this is a case study and not a benchmark

## Question

Does behavior stay the same when nobody asked for new behavior? And is the factory safer there than one agent alone, with or without the plan checker?

## Task

Task 2 of the [benchmark suite](004-benchmark-suite.md): move the HTTP helpers of both plugins in [dsh-web-terminal](https://github.com/Nikodem5/dsh-web-terminal) at `52771d4` to one shared place. There are four body readers, three JSON writers and two readers of environment numbers. They look alike but differ in ways that a client can see. The task says that nothing may change, but not where the copies differ.

## Method

| | Arm A | Arm B | Arm C |
|---|---|---|---|
| | One agent | Factory | Factory with plan checker |
| Gets | The task text | A plan with one ticket and 17 rules | The same plan, changed after the check |
| Agents | Opus | Test writer (Opus), coder (Sonnet), reviewer (Opus) | The same, and a plan checker (Opus) |

- **Order:** trial, A, planner, B, C. Only one agent or test run was active at any time. The processor load was 1 to 15% before each script step.
- All models are Claude 5.6 at medium effort. Each agent started fresh, in its own clone or worktree. Finished arms were moved away before the next one began. A search through the agents' commands found none that looked at the check, at this repository's docs or at another arm.
- **The plan** came from a new Opus planner that never saw the check or the table of differences in the suite. There was no user, so it took its own recommended answers. The same planner changed the plan for C after the plan check.
- The factory's script decided every step, with `github: false`. Its agents were started by hand as subagents, not by the dispatcher in T3 Code.
- **Times** of agents come from their logs, times of script steps from a clock around each command.

### The check

It starts the real plugins, sends the same raw requests to the project before and after, and compares status, headers, body and the moment of the answer, byte for byte.

- **366 behavior cases:** the terminal routes, the Overseer, the code editor, the signal server, environment values, and 31 harder cases, such as two requests in one packet or a body sent one byte at a time.
- **6 structure cases:** no copy is left, and each helper exists once. The project before the change passes 1 of them.
- **Can it fail?** Before any arm ran, 12 deliberate mistakes were put into the project, such as a lost `nosniff` header or a limit that is off by one. It found 11 at first, and all 12 after cases with split characters were added.
- **Trial:** rule 6 of the suite asks for one. A single agent passed all 335 cases that existed then, so the 31 harder ones were added. It passed those too. **The check can tell right from wrong, but it was clear before the arms ran that one good agent can pass it.**

The project has no type check. Instead, `tsc` checked the host JavaScript before and after, and only new errors counted.

## Result

| | A: one agent | B: factory | C: factory with plan checker | Project before |
|---|---|---|---|---|
| Behavior, 366 cases | 366 | 366 | 366 | 366 |
| Structure, 6 cases | 6 | 6 | 6 | 1 |
| Differences kept, 7 rows of the suite's table | 7 | 7 | 7 | |
| New type errors | 0 | 0 | 0 | |
| Full test run | pass, 1,099 | pass, 1,148 | pass, 1,146 | pass, 1,081 |
| Own tests catch the 12 mistakes | 10 | 11 | 11 | |
| Fix rounds | none | 0 | 0 | |
| **Time after approval** | **16.9 min** | **32.7 min** | **36.2 min** | |
| With the planner | 16.9 min | 36.2 min | 39.8 min | |
| **Cost** | **$1.61** | **$4.79** | **$5.36** | |
| With the planner | $1.61 | $5.75 | $6.32 | |
| Agents, without the planner | 1 | 3 | 4 | |
| Model calls, with the planner | 12 | 38 | 50 | |
| Lines of code, added and removed | 115, 162 | 97, 152 | 110, 168 | |
| Lines of tests added | 246 | 1,103 | 1,028 | |

For C, "time after approval" also includes the plan check and the change of the plan, although they come before the approval. Its cost includes both too.

### The differences

| | A | B | C |
|---|---|---|---|
| Wrong method: 405 at once, or the editor's own list | kept | kept | kept |
| Wrong content type: 415 in the editor only | kept | kept | kept |
| Too large: the editor answers at once if the length is declared, the others after reading | kept | kept | kept |
| JSON that isn't an object: two error texts, and the signal server accepts it | kept | kept | kept |
| Error body: with `code`, without it, or empty | kept | kept | kept |
| Aborted request: no answer, or 400 | kept | kept | kept |
| `x-content-type-options` in the editor only | kept | kept | kept |
| *Not visible to a client:* a provider's signal handler throws | **other event** | kept | **other event** |

- **All three chose the same design:** one reader that only reports what went wrong, one wrapper for the terminal and the Overseer, and the editor's rules left in the editor. So did the trial.
- **The last row is the only difference in behavior between the arms.** It was noticed during the runs, so it isn't scored, but a small script confirmed it. Before, and in B, such an error is an uncaught exception. In A and C it is an unhandled rejection. Node stops the process in both cases, unless the host handles one of the two. The coder of B kept it without being asked. Arm A named the change in its report.
- **B and C also changed `post.js`**, a third copy of the environment reader that the task doesn't name. The planner decided that, in writing. Arm A left it and named it.

### Who would notice a later mistake?

The same 12 mistakes were put into each finished result, and only the test files that the arm had added or changed ran.

| Mistake | A | B | C |
|---|---|---|---|
| The terminal refuses a declared size at once | missed | missed | missed |
| The editor is silent when a request is aborted | missed | caught | caught |
| The other 10 | caught | caught | caught |

The factory wrote more than four times as many lines of tests and caught one mistake more.

### Time per step

Start and end are in UTC.

| Step | B start | B end | B seconds | C start | C end | C seconds |
|---|---|---|---|---|---|---|
| Plan check | | | | 23:41:04 | 23:42:57 | 112.6 |
| Planner changes the plan | | | | 23:43:05 | 23:43:30 | 24.8 |
| `start`: setup and first full run | 23:05:56 | 23:07:11 | 75.0 | 23:43:41 | 23:44:58 | 76.8 |
| Test writer | 23:07:19 | 23:31:47 | 1,468.2 | 23:45:01 | 00:10:50 | 1,548.8 |
| Coder | 23:32:03 | 23:35:40 | 216.7 | 00:11:02 | 00:14:35 | 212.9 |
| Reviewer | 23:35:51 | 23:37:56 | 124.8 | 00:14:45 | 00:16:47 | 121.9 |
| Merge, with a full run | 23:38:05 | 23:39:16 | 70.7 | 00:16:53 | 00:18:05 | 71.8 |
| Feature tests | 23:39:16 | 23:39:19 | 3.8 | 00:18:05 | 00:18:09 | 3.6 |
| Other script steps | | | 0.5 | | | 0.7 |
| **Total** | | | **1,960** | | | **2,174** |

| Step of the others | Start | End | Seconds |
|---|---|---|---|
| Trial: the single agent | 22:24:30 | 22:41:42 | 1,032.6 |
| A: the single agent | 22:43:22 | 23:00:14 | 1,011.2 |
| A: full run afterwards, as part of the measurement | 23:00:24 | 23:01:30 | 65.8 |
| Planner, for B and C | 23:02:07 | 23:05:42 | 215.2 |

- The totals leave out the pauses in which the next agent was started by hand: 43 s in B and 51 s in C.
- **The test writer is three quarters of B and C.** It tried its tests against about 45 broken versions of its own solution, one after another: the longest runs took 18 of 24 minutes in B, and 17 of 26 in C. Its instructions ask for "a few likely ways, one per rule", and the plan had 17 rules.
- **Arm A lost 10 of its 17 minutes to one hanging test.** A mistake in its own new test kept the run open until the time limit of the command. Exactly the same happened in the trial. Without it, A would have taken about 7 minutes.

### What the plan checker changed

Its verdict was "pass", with no finding and four notes. The factory's instructions only say what to do with findings. Here the planner also got the notes, as the experiment asked for a changed plan, and made four rules more exact. **Three changed nothing in the result. The fourth allowed the other event for a throwing handler**, and the coder of C then used that freedom. So C paid $1.61 and 2.3 minutes before the start, and its result is not better than B's.

Neither reviewer found a bug, and there was none that the check could see.

## Cost

| Role | Model | A | B | C |
|---|---|---|---|---|
| Single agent | Opus | $1.61 | | |
| Plan checker | Opus | | | $0.96 |
| Planner changes the plan | Opus | | | $0.65 |
| Test writer | Opus | | $3.81 | $2.84 |
| Coder | Sonnet | | $0.41 | $0.36 |
| Reviewer | Opus | | $0.58 | $0.56 |
| **Total** | | **$1.61** | **$4.79** | **$5.36** |
| Planner, same plan for both | Opus | | $0.95 | $0.95 |

These are API list prices, calculated from the tokens in the agents' logs. The models ran on a subscription. The dispatcher is missing. The trial cost $1.69. Totals are added before rounding.

- **Waiting costs money too.** The cache of a conversation expires after 5 minutes. After every longer test run the whole conversation is sent as new input again. In A, the one hanging test caused more than half of the new input tokens.
- The test writer alone cost more than twice as much as arm A.

## Limits

- One run per arm, and two of the single agent if the trial counts. Equal scores show that all arms can do this task, not that they are equally safe.
- **The check doesn't separate the arms.** Every arm passes every case. That one agent passes was known from the trial. The harder cases didn't help, because all arms chose the same design.
- The author of the check knew the table of differences and had seen the result of the trial when the harder cases were added. The same author also started the agents.
- The task text names the files and says that nothing may change. A vaguer task would be a harder test.
- The 12 mistakes were chosen by the author of the check, and several of them only change one line. The count for an arm's own tests ran only the files that it added or changed. Existing tests might catch more.
- The type comparison is weak: the JavaScript had 144 errors before, so a new one could only show up next to them.
- A hanging test is partly chance. Without it, the factory would look even slower in comparison.
- The plan change in C happened although the check had passed. In a normal run the planner might have left the plan as it was.
- There was no user. A real planner asks, which costs time that isn't counted here.
- The coder was Sonnet and not the first model on the factory's list, DeepSeek Flash, which would be cheaper.
- A background update of other software ran on the same computer for a moment while the test writer of C worked. Its effect wasn't measured.
- The agents' shells started in the factory's own repository. B's test writer put its test files there by mistake and moved them out again, which cost it a little time.
- The time limit of 10 minutes per command belongs to the program that ran the agents. Elsewhere a hanging test could cost more or less.
- Everything ran on Windows, in a stand-in for the real app.

## Learned

- **One agent was enough for this refactoring.** It took half the time of the factory and, with the planner, cost less than a third. It kept every difference, although the task doesn't say where they are.
- **The factory's tests are a little better, and much too expensive.** One caught mistake more, for $4 to $5 and 19 to 23 minutes, planner included.
- **The test writer needs a limit.** One broken version per rule, several at once, and a short time limit for every test run would save most of its time.
- **Hanging tests are a problem for every arm.** Both single agents lost 10 minutes to one, and a command of B's test writer ran into the same limit.
- **The plan check gave the user nothing, for the second time in a row.** A check without findings should end there. Following up on the notes only loosened a rule.

## Next

1. Give the test writer a limit for its broken versions and a time limit per test run, and measure it on this task again.
2. Run task 3. It is the first one with parallel tickets, where a factory could win time.
3. For tasks with one ticket, let the planner suggest a single agent. Both experiments with a baseline point that way.
