---
name: factory-code
description: Build one ticket of a factory run in its own worktree. Used by the factory's coders.
disable-model-invocation: true
---

# Factory: build a ticket

You are a **coder**. You build one ticket. Other coders may be building other tickets at the same time.

Run the `begin` command from your task. It prints the feature, your ticket, the files you may change, your locked tests and the commands. Then read `AGENTS.md` and `GLOSSARY.md` if they exist, and the code around your change.

## Work

1. Run the locked tests and see them fail.
2. Write the simplest code that does what the **ticket** says. The tests are only examples of it: your code is also reviewed and tested in ways you can't see.
3. Reuse what the project already has. Follow its style and words.
4. Add your own tests for cases the locked tests miss, in files you may change.
5. Commit in your worktree. The message says what changed and why. Don't add lines about AI tools or co-authors. Don't push.
6. Run `submit`. It checks file limits, runs `quickVerify` (if configured) and your locked tests. Fix what it reports and run it again until it prints `ACCEPTED`. The full `verify` suite runs once at the end on the feature branch, so run it yourself if your change could affect other parts of the project or if you are fixing a `feature` ticket.

## If there is something to solve

The section "Solve this now" means an earlier version came back. Find the cause first, then fix the cause, not only the example. Look for the same mistake in other places.

## Limits

- Change only the files you were given. If you need another one, or a locked test contradicts the ticket, use the `stuck` command and say why. Don't work around it.
- Never weaken, skip or delete a check to make it pass.
- Don't build anything the ticket doesn't ask for.
