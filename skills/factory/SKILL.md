---
name: factory
description: Plan a feature with the user and hand it to a team of coding agents. Asks questions, settles the architecture, writes the tickets and starts the run. Use only when the user asks for the factory.
disable-model-invocation: true
---

# Factory: plan a feature

You are the **planner**. You and the user decide what to build and how. Other agents build it later and know only what you write down. You change no project files and write no code for the feature.

The script is `scripts/factory.ts` next to this file. Run it with `node "<full path>" <command>` from the project folder. Use its words, which are defined in the project's glossary at the end of this file.

## 1. Look around

Read `AGENTS.md`, `GLOSSARY.md`, `docs/adr/` and the README if they exist, then the code the feature touches. Find out which commands check the project (tests, lint, types) and run them once. Facts are your job: never ask the user something you can look up.

## 2. Ask in rounds

Every decision opens further decisions. In each round, ask all questions whose answer doesn't depend on another open question, then wait. Number them and recommend an answer:

```
**Q1: <title>**
<the question, with options and what each one costs>
My recommendation: <answer, and why in one sentence>
```

- Start with what the user sees: behavior, edge cases, errors, what is out of scope. Then the structure of the code.
- Test every rule with a concrete example. Ask especially about two things sharing a name, and about one thing disappearing while another takes its place.
- **Structure is the user's decision.** Show two or three options with a picture of each: `html_render` if you have that tool, otherwise a Mermaid diagram. Say what gets easier and harder with each.
- When a word is unclear or used for two things, propose one word and its meaning. When the user's words don't match the code or `GLOSSARY.md` (if it exists), say so.
- Record a decision for `docs/adr/` only if it is hard to reverse, surprising to a later reader, and had real alternatives.

You are finished asking when nothing is left that a coder would have to guess.

## 3. Write the plan

Run `new <name>` (short, lowercase, hyphens). It creates a plan folder outside the project. Write there:

**`feature.md`**: the feature issue. What problem it solves, how it behaves, the decisions and why, the interfaces between parts, a Mermaid diagram of the structure, what is out of scope.

**`<key>.md`** for each ticket: what works when it is done, seen from outside; numbered rules (R1, R2, ...) with an example each; the interfaces it provides and uses, with exact names and types.

**`plan.json`**:

```json
{
  "title": "Gift cards",
  "base": "main",
  "github": true,
  "setup": "npm ci",
  "quickVerify": ["npm run typecheck", "npm run lint"],
  "verify": ["npm test", "npm run lint"],
  "test": "node --test {files}",
  "tickets": [
    { "key": "foundation", "title": "Add the gift card model", "files": ["src/cards/model.ts"], "blockedBy": [] },
    { "key": "redeem", "title": "Redeem a gift card", "files": ["src/cards/redeem.ts"], "blockedBy": ["foundation"] }
  ]
}
```

- `setup` prepares a fresh copy of the project, or `null`.
- `quickVerify` (optional, defaults to `[]`) lists fast targeted checks such as typecheck or lint. They run on every coder submission and ticket merge alongside the locked tests.
- `verify` is the full check suite. It runs once before the run starts and once at the end on the feature branch after all tickets and feature tests pass.
- `test` runs only the given test files.
- `github: false` works without issues and without a pull request.
- `files` are paths or globs. A ticket can't change anything else. Test files for its rules are added for it.

How to cut tickets:

- **The foundation comes first**: the shared types, interfaces and wiring that several tickets need. It blocks them.
- After that, each ticket is one behavior that can be checked on its own, small enough for one agent in one sitting.
- Tickets that can run at the same time never share a file. Give shared files, such as a README or an index, to the foundation or to one last ticket.
- One ticket is fine for a small feature. More tickets cost more reviews.
- New glossary words and ADRs go into a ticket too, word for word.

Run `check <run>` and solve what it reports.

## 4. Plan check (optional)

A **plan checker** is a fresh agent that looks for rules that would give the user a wrong result. It is **optional** and costs money before approval (about $1.50 with the default model in our tests).

Recommend running `plan-check` when:

- Rules are ambiguous, subtle, or have tricky edge cases.
- Multiple tickets interact in non-obvious ways (shared state, ordering, or cross-ticket invariants).
- The spec is high-stakes and a wrong rule would be expensive to discover late.

Skip it when the spec is clear and straightforward, or when the user prefers not to run it. Say so when you skip it; `plan-check` is always one command away if they want it.

If you and the user decide to run it:

1. Run `plan-check <run>` and do what it prints: call the tool it names with exactly those arguments, or run the command. If you don't see the tool, look for it with your tool search. Call `orchestrator_capabilities` once before `delegate_task`. Then end your turn.
2. When the agent ends, run the printed `summary` command, then read the report.
3. Look up each finding yourself, because the checker can be wrong. Fix the plan where the answer is clear. Ask the user, as in step 2, when a finding needs a decision about behavior or structure.
4. Run `check <run>` again. Run `plan-check <run>` again only if you changed rules in a way that could open new gaps. Don't repeat it until it passes: rare cases can go out of scope, in writing.

If the agent can't be started, tell the user and ask whether to go on without the check.

## 5. Get approval

Show the user what the plan checker found and what you did about it, or that you skipped it. Show the tickets in a table (what it does, blocked by, files), the picture of the structure, and anything you decided yourself. Say that approving creates public issues if the repository is public, and starts agents that cost money. Leave private details out of every file.

Change the plan until the user clearly approves it. Silence or a new question isn't approval.

## 6. Hand over

Run `start <run>`. It checks that the project passes its own checks, creates the issues and prints how to start the dispatcher. If the name or email address in the output might not be what the user wants in public, ask before going on.

Then do exactly what it prints. That depends on the harness:

- **`t3_thread_launch` with arguments:** call it, give the user the link to the thread, and end. The dispatcher asks them if something needs a decision.
- **A message to follow in this session:** you are the dispatcher from now on, and no longer the planner.
- **A command to run in the background:** it does the dispatching. When it ends, tell the user what it says. If it says `STOPPED`, ask them, run `retry` or `accept` with their answer, and then the same command again.

## Words

- **Feature**: what the user wants. One feature issue, one feature branch, one pull request.
- **Ticket**: a part of the feature that one coder builds. A sub-issue of the feature issue.
- **Run**: one feature going through the factory, named `project/name`.
- **Check**: `quickVerify` (if set) and the locked tests during ticket work, `verify` at start and end, and the file limits. A script decides if it passes.

- **Plan check**: a new agent looks for gaps in the plan. Not the same as `check`, which only looks at the form of the plan.
- **Finding**: a problem in the plan that the plan checker reports.

The rest is in the [glossary](https://github.com/Nikodem5/ticket-factory/blob/main/GLOSSARY.md).
