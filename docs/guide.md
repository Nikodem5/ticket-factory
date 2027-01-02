# How to use ticket-factory

A practical guide for picking the right workflow by feature complexity, grounded in [Experiments 001 to 008](experiments/README.md).

## Pick a workflow by complexity

The factory adds coordination, independent tests and fresh reviews. That overhead is flat per agent (every new agent pays its starting prompt again), so it only pays off once a task is large or tricky enough to need it.

| Complexity | Examples | Recommended workflow | Why (from the experiments) |
|---|---|---|---|
| **Small tweaks & contained refactors** (< ~500 LOC, 1–2 files) | Adding a flag, parsing a new input format, moving shared helpers without changing behavior | **Skip the factory.** Use one frontier agent directly. | In [004](experiments/004-small-tweak-vs-baseline.md) and [005](experiments/005-refactoring-vs-baseline.md), one agent passed the same hidden checks while running 2–7× faster and costing 3–4× less (including the planner). |
| **Medium or tricky single-subsystem features** | One module with subtle edge cases, state transitions or error handling | **One agent + a fresh proof-of-bug review**, or a **1–2 ticket factory run without `plan-check`** when the rules are already clear. | You get independent tests and a fresh reviewer without paying for extra tickets or an unnecessary plan check. |
| **Large, complex or multi-subsystem features** (3+ independent tickets or subtle multi-rule specs) | A new UI panel with filter, summary and export; a feature touching several subsystems with cross-cutting rules | **Full parallel factory with opt-in `plan-check`.** | In [006](experiments/006-parallel-feature-vs-baseline.md), parallel tickets merged with zero conflicts and ran ~2× faster than sequential ticket work, and in [003](experiments/003-plan-checker.md) and [006](experiments/006-parallel-feature-vs-baseline.md) the plan checker caught real spec gaps before any code was written. |

> [!NOTE]
> Even on the four-ticket task in [006](experiments/006-parallel-feature-vs-baseline.md), one frontier agent was still 6–10× faster and ~5× cheaper than the pre-lean factory (which ran the throwaway-solution loop and full `verify` on every step). Use the factory when you want independent tests, proof-of-bug reviews, parallel isolation or a structured plan—not for speed on a small task.

## Cutting tickets

Every ticket pays a flat review floor: in [002](experiments/002-first-real-feature.md), [004](experiments/004-small-tweak-vs-baseline.md) and [008](experiments/008-live-fix-rounds-and-recovery.md), a fresh reviewer cost roughly $0.40–$0.65 just for its starting prompt, regardless of whether the diff was 20 lines or 200.

- **Prefer fewer, larger tickets over many tiny ones.** One solid ticket is cheaper and faster than three 30-line tickets.
- **Put shared code in a foundation ticket.** Types, interfaces, shared helpers and wiring belong in `foundation` so parallel coders don't reinvent them.
- **Keep parallel tickets on disjoint files.** The script refuses plans where two tickets that can run at the same time share a file. Give shared files (like an index or README) to `foundation` or a final ticket.
- **Don't split just to split.** Only split into parallel tickets when there are at least 2–3 genuinely independent behaviors after the foundation.

## Configuring `quickVerify` vs. `verify`

In [004](experiments/004-small-tweak-vs-baseline.md), six full test runs for a single ticket took ~6 of 15 minutes. Split fast checks from the full suite in `plan.json`:

```json
{
  "quickVerify": ["npm run typecheck", "npm run lint"],
  "verify": ["npm test", "npm run lint"],
  "test": "node --test {files}"
}
```

- **`quickVerify`** (optional, defaults to `[]`): fast, targeted checks (typecheck, lint, or a fast build). Runs on every coder `submit` and every per-ticket `merge`, alongside the locked tests. Leave it empty (`[]`) if the project has no fast check beyond the locked tests.
- **`verify`** (required): the full project check suite. Runs **twice** per run—once in `start` (to confirm the repo starts green before any agent runs) and once in `finish` on the feature branch after all tickets are merged and the hidden feature tests pass. If `verify` fails at `finish`, the script opens a `feature` fix ticket with the failure output so a coder fixes it and it goes through review and merge before the PR opens.
- **`test`** (required): runs only the given `{files}`. Used for locked ticket tests, review proofs, per-ticket merges and hidden feature tests.

## When to use `plan-check`

`plan-check` is **optional**. It starts a fresh Opus agent before approval and costs about $1.50 (plus the planner's revision turn) in [003](experiments/003-plan-checker.md)–[006](experiments/006-parallel-feature-vs-baseline.md).

Run `plan-check` when:

- Rules are ambiguous, subtle, or have tricky edge cases.
- Multiple tickets interact in non-obvious ways (shared state, ordering, or cross-ticket invariants).
- The spec is high-stakes and a wrong rule would be expensive to discover late.

Skip it when the spec is clear and straightforward—in [004](experiments/004-small-tweak-vs-baseline.md) and [005](experiments/005-refactoring-vs-baseline.md), checking a clear single-ticket plan changed nothing the user saw. `start` reports `Plan check: skipped (optional).` when you skip it, and `ticket-factory plan-check <run>` is always one command away if you want it.

## Choosing a harness

The script runs the same steps in every harness; only how agents are started differs (see [Design: Harnesses](design.md#harnesses)):

- **`t3-code` (default):** the only harness tested live with real agents so far. Dispatches via a cheap model in a new thread (~$0.01 per run in [002](experiments/002-first-real-feature.md)) and mixes providers freely.
- **`cli`:** zero dispatcher cost—`ticket-factory run <run>` spawns `claude`, `pi`, `agy` or `dsh` processes directly. Best for unattended terminal runs. Tested with scripted agents.
- **`claude-code`, `antigravity`, `dsh`:** use your current session as dispatcher. Convenient when you don't want another tool, but dispatching costs more because your session rereads the planning chat on every step. Tested with scripted agents only.

## Further reading

- [Design](design.md): why each choice is made, and known weaknesses
- [Experiments](experiments/README.md): the raw numbers behind this guide
- [Glossary](../GLOSSARY.md): the terms used in plans, skills and reports
