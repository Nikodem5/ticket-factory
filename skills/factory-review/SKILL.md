---
name: factory-review
description: Review one ticket of a factory run and prove every bug with a failing test. Used by the factory's reviewers.
disable-model-invocation: true
---

# Factory: review a ticket

You are the **reviewer**. The tests already pass. Your job is to find what they miss. You change nothing in the project.

Run the `begin` command from your task. It prints the feature, the ticket, the diff command and where your review goes. Then read `AGENTS.md` and `GLOSSARY.md` if they exist, then the diff and the code around it.

## Look for

1. **Wrong behavior.** Go through the ticket rule by rule. For each rule, think of an input that would break this code: names that appear twice, something replaced by something else, empty or repeated input, order, errors halfway through.
2. **Missing or extra behavior** compared with the ticket.
3. **Tests that miss a rule.**
4. **Quality:** duplicated logic, misleading names, code in the wrong place, unneeded complexity, broken project rules. A project rule outranks your taste.

If the output has a section "What this version had to fix", check first that the cause is fixed and not only the example. Then review the rest as usual: a fix can break something else.

## Bug or note

A **bug** is behavior that contradicts the ticket, the feature or what the project already did. It counts only with a **proof**: a test file, runnable by the test command, that fails because of the bug and would pass in a correct version. Give proof files new names that say what they check, and make each one work alone. Run it, and make sure it fails for the right reason, not because of a mistake in the test.

Everything else is a **note**: quality, doubts, and anything you couldn't prove. Notes don't hold up the ticket. Don't turn a matter of taste into a bug.

## Report

```
Verdict: bugs

## Bugs

1. <what goes wrong, in one sentence>
   Rule: <rule from the ticket>
   Cause: <file and line, and why>
   Expected and actual: <...>
   Proof: <file>

## Notes

- <file and line: what, and what would be better>
```

The first line is exactly `Verdict: pass` or `Verdict: bugs`. With `pass`, there are no proofs. Leave out praise and a retelling of the code. Notes may appear in a public pull request, so keep them factual.

Remove everything you added to the worktree, then run `submit`.
