import assert from "node:assert/strict";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ADD, lab, RUN, spec, ticket } from "./lab.ts";

test("retry --unlock-tests lets a coder fix a contradicting test and pass submit", (t) => {
  const lb = lab(t);
  // Locked test contradicts the rule: expects add(1, 2) === 99 instead of 3.
  lb.plan([ticket("add")], { add: spec("add", "add", "add(1, 2) === 99"), feature: spec("add", "add", "add(2, 2) === 4") });

  lb.dispatcher("started", "add-code-1", "task");
  const dir = lb.worktree();
  assert.ok(lb.factory(dir, "begin", RUN, "add-code-1").ok);
  assert.ok(lb.factory(dir, "stuck", RUN, "add-code-1", "Locked test expects 99 instead of 3.").ok);
  const stopped = lb.dispatcher("finished", "add-code-1");
  assert.match(stopped, /^STOPPED/);
  assert.match(stopped, /--unlock-tests/);
  // No commit was recorded, so accept must not be offered.
  assert.doesNotMatch(stopped, /To merge a ticket as it is/);

  assert.match(lb.dispatcher("retry", "add", "--unlock-tests", "Rule is right; fix the test to expect 3."), /add-code-2/);
  lb.done("add-code-2", (work, text) => {
    assert.match(text, /# User decisions[\s\S]*Rule is right; fix the test to expect 3\./);
    assert.match(text, /test\/add\.test\.mjs/);
    lb.code({ "src/add.mjs": ADD, "test/add.test.mjs": spec("add", "add", "add(1, 2) === 3") })(work);
  });
  assert.match(lb.done("add-review-1", lb.review("add-review-1", "Verdict: pass")), /^DONE/);
});

test("retry --replace-test swaps a locked test file while keeping it locked", (t) => {
  const lb = lab(t);
  lb.plan([ticket("add")], { add: spec("add", "add", "add(1, 2) === 99"), feature: spec("add", "add", "add(2, 2) === 4") });

  lb.dispatcher("started", "add-code-1", "task");
  const dir = lb.worktree();
  assert.ok(lb.factory(dir, "begin", RUN, "add-code-1").ok);
  assert.ok(lb.factory(dir, "stuck", RUN, "add-code-1", "Wrong locked test.").ok);
  assert.match(lb.dispatcher("finished", "add-code-1"), /^STOPPED/);

  const approved = join(lb.runDir, "approved-add.test.mjs");
  lb.write(lb.runDir, { "approved-add.test.mjs": spec("add", "add", "add(1, 2) === 3") });
  assert.match(lb.dispatcher("retry", "add", `--replace-test=test/add.test.mjs=${approved}`, "Use the approved test."), /add-code-2/);

  // Test remains locked: editing it must still be rejected.
  const { handIn } = lb.agent("add-code-2", lb.code({ "src/add.mjs": ADD, "test/add.test.mjs": spec("add", "add", "true") }));
  assert.equal(handIn.ok, false);
  assert.match(handIn.text, /These tests are locked/);

  lb.dispatcher("finished", "add-code-2");
  lb.done("add-code-3", lb.code({ "src/add.mjs": ADD }));
  assert.match(lb.done("add-review-1", lb.review("add-review-1", "Verdict: pass")), /^DONE/);
});

test("user decisions persist for both coder and reviewer across a subsequent fix round", (t) => {
  const lb = lab(t);
  lb.plan([ticket("add")], { add: spec("add", "add", "add(1, 2) === 3"), feature: spec("add", "add", "add(2, 2) === 4") });

  lb.dispatcher("started", "add-code-1", "task");
  const dir = lb.worktree();
  assert.ok(lb.factory(dir, "begin", RUN, "add-code-1").ok);
  assert.ok(lb.factory(dir, "stuck", RUN, "add-code-1", "Clarify negative numbers.").ok);
  assert.match(lb.dispatcher("finished", "add-code-1"), /^STOPPED/);
  assert.match(lb.dispatcher("retry", "add", "Always return 0 when inputs are negative."), /add-code-2/);

  lb.done("add-code-2", (work, text) => {
    assert.match(text, /# User decisions[\s\S]*Always return 0 when inputs are negative\./);
    lb.code({ "src/add.mjs": ADD })(work);
  });

  // Reviewer 1 sees the decision and files a bug, triggering a fix round that overwrites t.problem.
  lb.done("add-review-1", (work, text) => {
    assert.match(text, /# User decisions[\s\S]*Always return 0 when inputs are negative\./);
    lb.review("add-review-1", "Verdict: bugs\n\nMissing negative check.", {
      "test/neg.test.mjs": spec("add", "add", "add(-1, -2) === 0"),
    })();
    void work;
  });

  // Coder 3 and Reviewer 2 in the fix round must STILL see the user decision.
  lb.done("add-code-3", (work, text) => {
    assert.match(text, /# User decisions[\s\S]*Always return 0 when inputs are negative\./);
    lb.code({ "src/add.mjs": "export const add = (a, b) => (a < 0 && b < 0 ? 0 : a + b);\n" })(work);
  });
  assert.match(lb.done("add-review-2", (_work, text) => {
    assert.match(text, /# User decisions[\s\S]*Always return 0 when inputs are negative\./);
    lb.review("add-review-2", "Verdict: pass")();
  }), /^DONE/);
});

test("stuck records a clean commit so accept works and STOPPED offers accept only with code", (t) => {
  const lb = lab(t);
  lb.plan([ticket("add")], { add: spec("add", "add", "add(1, 2) === 99"), feature: spec("add", "add", "add(2, 2) === 4") });

  // Coder 1 commits working code before calling stuck on the wrong locked test.
  lb.dispatcher("started", "add-code-1", "task");
  const dir = lb.worktree();
  assert.ok(lb.factory(dir, "begin", RUN, "add-code-1").ok);
  lb.code({ "src/add.mjs": ADD })(dir);
  const sha = lb.git(dir, "rev-parse", "HEAD");
  assert.ok(lb.factory(dir, "stuck", RUN, "add-code-1", "Code is committed; locked test expects 99.").ok);

  const stopped = lb.dispatcher("finished", "add-code-1");
  assert.match(stopped, /^STOPPED/);
  assert.match(stopped, /To merge a ticket as it is/);
  assert.equal(lb.git(lb.project, "rev-parse", "refs/factory/sums/add"), sha);

  // Next coder after retry starts from the committed sha instead of starting from scratch.
  assert.match(lb.dispatcher("retry", "add", "--unlock-tests", "Fix the test and keep the code."), /add-code-2/);
  lb.done("add-code-2", (work) => {
    // src/add.mjs from the stuck coder's commit is already present.
    assert.ok(existsSync(join(work, "src/add.mjs")));
    lb.code({ "test/add.test.mjs": spec("add", "add", "add(1, 2) === 3") })(work);
  });
  assert.match(lb.done("add-review-1", lb.review("add-review-1", "Verdict: pass")), /^DONE/);
});

test("feature ticket keeps earlier ticket tests locked and prints all original ticket rules", (t) => {
  const lb = lab(t);
  lb.plan([
    { key: "add", title: "Add numbers", files: ["src/add.mjs", "test/*.test.mjs"], blockedBy: [] },
  ], {
    add: spec("add", "add", "add(1, 2) === 3"),
    feature: spec("add", "add", "add('1', 2) === 3"),
  });
  lb.done("add-code-1", lb.code({ "src/add.mjs": ADD }));
  assert.match(lb.done("add-review-1", lb.review("add-review-1", "Verdict: pass")), /feature-code-1/);

  // Feature coder sees original ticket rules AND cannot weaken/empty earlier ticket's locked test.
  const { handIn, instructions } = lb.agent("feature-code-1", (dir) => {
    lb.code({
      "src/add.mjs": "export const add = (a, b) => Number(a) + Number(b);\n",
      "test/add.test.mjs": "// emptied\n",
    })(dir);
  });
  assert.match(instructions, /## Ticket add: Add numbers[\s\S]*Build add\./);
  assert.equal(handIn.ok, false);
  assert.match(handIn.text, /These tests are locked[\s\S]*test\/add\.test\.mjs/);

  lb.dispatcher("finished", "feature-code-1");
  lb.done("feature-code-2", lb.code({ "src/add.mjs": "export const add = (a, b) => Number(a) + Number(b);\n" }));
  assert.match(lb.done("feature-review-1", (_dir, text) => {
    assert.match(text, /## Ticket add: Add numbers[\s\S]*Build add\./);
    lb.review("feature-review-1", "Verdict: pass")();
  }), /^DONE/);
});

test("reports directory is pre-created by start and by begin for reviewers and plan-checkers", (t) => {
  const lb = lab(t);
  assert.ok(lb.factory(lb.project, "new", "sums").ok);
  lb.write(join(lb.runDir, "plan"), {
    "plan.json": JSON.stringify({ title: "Sums", base: "main", github: false, setup: null, verify: ["node --test"], test: "node --test {files}", tickets: [ticket("add")] }),
    "feature.md": "Add sums.",
    "add.md": "Build add.",
  });

  // Plan-checker begin pre-creates reports/ even before start().
  assert.equal(existsSync(join(lb.runDir, "reports")), false);
  assert.ok(lb.factory(lb.project, "plan-check", RUN).ok);
  const pcDir = lb.worktree();
  assert.ok(lb.factory(pcDir, "begin", RUN, "plan-check-1").ok);
  assert.equal(existsSync(join(lb.runDir, "reports")), true);

  // Remove reports/ and verify start() creates it.
  rmSync(join(lb.runDir, "reports"), { recursive: true, force: true });
  lb.dispatcher("start");
  assert.equal(existsSync(join(lb.runDir, "reports")), true);

  // Run through tests + code, remove reports/ again, and verify reviewer begin() creates it.
  lb.dispatcher("next");
  lb.done("tests-1", () => {
    lb.write(join(lb.runDir, "suites", "add"), { "test/add.test.mjs": spec("add", "add", "add(1, 2) === 3") });
    lb.write(join(lb.runDir, "suites", "feature"), { "test/feature.test.mjs": spec("add", "add", "add(2, 2) === 4") });
  });
  lb.done("add-code-1", lb.code({ "src/add.mjs": ADD }));
  rmSync(join(lb.runDir, "reports"), { recursive: true, force: true });
  lb.dispatcher("started", "add-review-1", "task");
  const revDir = lb.worktree();
  assert.ok(lb.factory(revDir, "begin", RUN, "add-review-1").ok);
  assert.equal(existsSync(join(lb.runDir, "reports")), true);
});
