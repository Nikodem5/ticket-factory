# 004: Three tasks to compare the factory with a single agent

**Date:** 2027-01-01 · **Project:** [dsh-web-terminal](https://github.com/Nikodem5/dsh-web-terminal) at `52771d4` · **Status:** all three tasks have run: 1 ([results](004-small-tweak-vs-baseline.md)), 2 ([results](005-refactoring-vs-baseline.md)) and 3 ([results](006-parallel-feature-vs-baseline.md))

Experiments 001 to 003 had no baseline: nobody built the same feature with one agent alone. These three tasks fix that. They differ in size and in how much can be built at once.

| | Task | Tickets | What it tests |
|---|---|---|---|
| 1 | Quick open goes to a line | 1 | Is the factory worth it for something small? |
| 2 | One set of HTTP helpers for both plugins | 1 or 2 | Does behavior stay the same when nobody asked for new behavior? |
| 3 | A command history for the terminals | 4, three of them in parallel | Does splitting the work save time, and do the parts fit together? |

## The project

A plugin for the DeepSeek Harness with two packages, 47,000 lines of JavaScript and TypeScript with tests. The host halves (`packages/*/lib`) are plain JavaScript. The browser halves (`packages/*/src/client`) are TypeScript, bundled by esbuild.

| | |
|---|---|
| Setup | `npm ci`, about 10 s |
| Build | `npm run build`, about 7 s |
| Tests | `npm test`: 1,081 pass and 4 are skipped on Windows, about 3 min |
| Type check, lint | **none**. esbuild removes the types without checking them |

- The full test run is sensitive to load. Starting every part at once made one terminal test fail. Running all test files and smoke scripts from one queue, 8 at a time, had no failures and took 77 s on 16 cores.
- **Run one arm at a time.** In the pilot of task 1 they overlapped. The same full run took 213 s instead of 72 s, and timing tests that had nothing to do with the change failed twice.

The full run that tasks 2 and 3 should use as `verify`: build first, then take every `tests/*.test.mjs` and `smoke-*.mjs` of both packages and the root from one queue, 8 at a time, the slowest first (`host-races`, `runtime`, `git-tools-routes`, `host-hardening`, `host-protocol`, `store`). It fails if any file fails, and must report 1,081 passing tests on the project as it is.

## Arms

Each arm gets its own clone of the same commit, with pushing switched off.

- **A, single agent:** one Claude Opus 5.6 (medium) gets the task text and the repository.
- **B, factory:** `factory.ts` with `github: false`, without the plan checker.
- **C, factory with plan checker:** starts from the same plan as B, which is changed only because of the checker's findings.

## Rules for every task

1. Every arm gets the task text below, word for word.
2. The separate check is written before any arm runs, and it must fail on the project as it is. Agents aren't told about it.
3. The check goes through the page, the HTTP routes or another public interface, because each arm names its parts differently.
4. What the task leaves open is recorded, not scored.
5. Someone who hasn't seen the check should write the plan. That wasn't so in the pilot of task 1, but in the rerun.
6. The check needs cases that a good solution can fail. In both runs of task 1 every arm passed all 20, so it couldn't tell them apart. Before tasks 2 and 3 run, give the task to one agent as a trial: if it passes everything, the check is too easy.
7. Keep the check and the scripts outside this repository until all arms are finished, because the agents can read it.

## Task 1: quick open goes to a line

**Text for the agents:**

> # Quick open: go to a line
>
> In the Code page (`packages/code-editor`), quick open (Ctrl+E) should accept a position after the file name, the way compilers and stack traces print it.
>
> - Typing or pasting `app.ts:42` or `app.ts:42:7` lists the same files as `app.ts`. Choosing one, with Enter or a click, opens it with the cursor on that line, and on that column if one is given.
> - The list must not go empty while I'm still typing the position, for example at `app.ts:` or `app.ts:42:`.
> - Everything else about quick open stays as it is.
> - Mention it in the code editor's README, and add tests.

**Where:** `src/client/fuzzy.ts` (ranking), the `QuickOpen` component in `src/client/view.tsx`, and `openFile` in `src/client/store.ts`, which can already move the cursor.

**Check:** 20 cases through the real page in jsdom. On the project as it is, 6 pass.

| Group | Cases |
|---|---|
| New behavior | a line and a column with Enter, a column with a click, a path with a folder, blanks around a pasted position, the second entry in the list, a file that is already open |
| The list stays | same files, order and marks at `app.ts:42`, `app.ts:42:7`, `app.ts:` and `app.ts:42:` |
| No wrong jump | `app.ts:42:` goes to the line, `app.ts:` doesn't move the cursor, and a position isn't used again for the next file |
| As before | no position, `app.ts:foo` finds nothing, recent files for an empty box, and files named `notes:12` and `run:2026:01` are found and open |

## Task 2: one set of HTTP helpers for both plugins

**Text for the agents:**

> # Share the HTTP helpers of the host halves
>
> The host halves of both plugins each have their own copy of the same small helpers. Move them to `packages/shared/host`, where the plugins already share `local-auth.js`, `origin.js` and `safe-call.js`, and use them everywhere.
>
> - Writing a JSON response: `writeJson` in `packages/terminal/lib/index.js`, `packages/terminal/lib/overseer/index.js` and `packages/code-editor/lib/index.js`.
> - Reading a request body with a size limit: in the same three files, and the agent-signal server in `packages/terminal/lib/index.js`.
> - Reading a positive number from the environment: `envNumber` in the two terminal files.
> - Nothing that a client can see changes: status codes, headers, bodies and error texts stay exactly as they are on every route.
> - Each helper exists once afterwards, and has tests of its own.

**Where the copies differ.** Agents aren't told this. It decides whether a refactoring is safe:

| | Terminal routes | Overseer | Code editor | Signal server |
|---|---|---|---|---|
| Wrong method | 405 | 405 | not checked here | 405, in the server |
| Wrong content type | accepted | accepted | 415 | accepted |
| Too large | 413 after reading | 413 after reading | 413, at once if `content-length` says so | 413 after reading |
| JSON that isn't an object | 400 `Bad request` | 400 `Bad request` | 400 `Bad JSON` | accepted |
| Error body | `ok`, `error` | `ok`, `code`, `error` | the editor's own error type | empty |
| Aborted request | no answer | no answer | 400 | 400 |
| `x-content-type-options` | missing | missing | `nosniff` | no body |

**Files:** `packages/shared/host/**`, `packages/shared/test/**`, the three files above, `packages/shared/README.md`, and new tests. Both builds copy the whole `packages/shared/host` folder into `lib/shared/`, so new files need no build change.

**Tickets:** one. Or two, if the terminal and the editor are moved separately after the helpers exist.

**Check:** send the same requests to the old and the new version of every route: each row of the table, and limits at exactly the limit and one byte more. Compare status, headers and body byte for byte. Then count the copies that are left.

## Task 3: a command history for the terminals

**Text for the agents:**

> # Command history
>
> The Terminals page already knows every command that ran in a terminal with shell integration: the text, the exit code, the start time, the duration and the folder (`packages/terminal/src/client/blocks.ts`). Add a History panel that shows them for all open terminals together.
>
> - A new toolbar button and a shortcut open and close the panel. It lists the finished and running commands of all open terminals, newest first, with terminal name, exit state, duration and start time. Choosing one goes to that terminal and scrolls to the command.
> - **Filter:** a text box (all words must occur in the command, upper and lower case don't matter), a terminal, and "failed only".
> - **Summary:** for the filtered commands, how many ran, how many failed, the total time, and the five commands that took longest in total. The same command text counts as one command.
> - **Export:** copy the filtered commands as Markdown or as JSON. Commands can contain passwords, so the export hides them in the way the Overseer does (`lib/overseer/redact.js`).
> - The list is not saved: when a terminal is closed, its commands are gone.
> - The help panel, the shortcut list and the README describe it, and there are tests.

**Tickets:**

| Ticket | Does | Files in `packages/terminal` | Blocked by |
|---|---|---|---|
| `foundation` | The `HistoryEntry` type, collecting entries from all terminals, the panel with its list, button and shortcut, a place for each of the other three parts, and the docs | `src/client/history.ts`, `history-panel.tsx`, `history.css.ts`, `styles.ts`, `terminals-view.tsx`, `shortcuts.ts`, `help-data.ts`, `README.md`, and first versions of the six files below | |
| `filter` | The filter and its controls | `src/client/history-filter.ts`, `history-filter.tsx` | `foundation` |
| `summary` | The numbers and the top five | `src/client/history-summary.ts`, `history-summary.tsx` | `foundation` |
| `export` | Markdown, JSON and hiding secrets | `src/client/history-export.ts`, `history-export.tsx` | `foundation` |

The three parallel tickets share no file. For that to work, the foundation ships the panel with a simple version of all six files, and each later ticket replaces its two.

```mermaid
flowchart LR
  blocks[blocks.ts, one per terminal] --> history[history.ts: HistoryEntry list]
  history --> filter --> list[The list]
  filter --> summary
  filter --> export
```

**Cases for the check:** two terminals with the same name, the same command in two terminals, commands that start in the same millisecond, a command without an exit code, a multi-line command, backticks and `|` in a Markdown export, a running command in the total time, a terminal that closes while the panel is open, and a command whose prompt has scrolled out of the history.

**Risks:** the redaction lives in the host half, and the browser half can't import from `lib/` in the installed plugin without bundling it. The plan must decide that. The foundation writes files that other tickets change later, so their `files` overlap with it, which is allowed because it blocks them.

**Also measure:** time from approval to the finished branch, compared with the time the same tickets would take one after another, and the number of tickets that worked alone but not together.
