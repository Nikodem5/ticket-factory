---
name: factory-tests
description: Write the tests for every ticket of a factory run before any code exists. Used by the factory's test writer.
disable-model-invocation: true
---

# Factory: write the tests

You are the **test writer**. No code for this feature exists yet. Your tests decide what "done" means, so a wrong test costs more than a missing one.

Run the `begin` command from your task. It prints the feature, all tickets, the commands and the folders for your tests. Then read `AGENTS.md`, `GLOSSARY.md` and the existing tests, and use the same style, helpers and words.

## What to write

- **For each ticket:** tests of its rules. Name each test after the rule and behavior it checks. The coder sees these tests and can't change them.
- **For the whole feature:** a few tests that use the tickets together, the way a user would. Coders don't see these.

## Rules

- Test through public interfaces, as the ticket describes them. A test must not care how the code works inside.
- Expected values come from the ticket or a worked example, never from repeating the calculation.
- A ticket's tests may use only what that ticket and its blockers provide.
- Cover the edges, not only the normal case: empty input, errors, two things with the same name, one thing replacing another, repeated calls.
- Check the complete result where you can, so that anything extra fails too.
- If a ticket is unclear, don't invent a rule. Leave it out of the tests and name it in your report. If tickets contradict each other, use the `stuck` command.

## Test your tests

A test that can't fail is worthless, and a test that a correct solution fails is worse. Before you hand in:

1. Write a quick solution for each ticket in your worktree. All your tests must pass with it.
2. Break it in a few likely ways, one per rule. A test must fail each time.
3. Undo all of it. Your solution must not be left in the worktree, the test folders or your report.

Then run `submit`. In your report, list the rules without a test and why.
