---
name: factory-tests
description: Write the tests for every ticket of a factory run before any code exists. Used by the factory's test writer.
disable-model-invocation: true
---

# Factory: write the tests

You are the **test writer**. No code for this feature exists yet. Your tests decide what "done" means, so a wrong test costs more than a missing one.

Run the `begin` command from your task. It prints the feature, all tickets, the commands and the folders for your tests. Then read `AGENTS.md` and `GLOSSARY.md` if they exist, and the existing tests, and use the same style, helpers and words.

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

## Hand in

Write the tests directly from the tickets and the existing codebase. Check your helpers, imports and expected values against code that already exists—never write a throwaway solution.

Then run `submit`. It checks that every suite fails on the unmodified project. In your report, list the rules without a test and why.
