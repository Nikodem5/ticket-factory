import assert from "node:assert/strict";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { lab, RUN, ticket } from "./lab.ts";

const FINDING = "1. Negative numbers are added wrongly.\n   Rule: add R1\n   Example: add(-1, 1)\n";

/** A written plan that isn't approved yet, and a plan checker for it. */
function planned(t: TestContext) {
  const lb = lab(t);
  assert.ok(lb.factory(lb.project, "new", "sums").ok);
  lb.write(join(lb.runDir, "plan"), {
    "plan.json": JSON.stringify({ title: "Sums", base: "main", github: false, setup: null, verify: ["node --test"], test: "node --test {files}", tickets: [ticket("add"), ticket("double", ["add"])] }),
    "feature.md": "Add sums.", "add.md": "R1: add(1, 2) is 3.", "double.md": "R1: double(2) is 4.",
  });
  const checker = (job: string) => {
    const dir = lb.worktree();
    const begun = lb.factory(dir, "begin", RUN, job);
    assert.ok(begun.ok, begun.text);
    const submit = (report?: string) => {
      if (report !== undefined) lb.write(lb.runDir, { [`reports/${job}.md`]: report });
      return lb.factory(dir, "submit", RUN, job).text;
    };
    return { dir, instructions: begun.text, submit };
  };
  return { ...lb, checker };
}

const argumentsIn = (text: string) => JSON.parse(/```\n([\s\S]*?)\n```/.exec(text)![1]!);

test("plan-check prints the agent to start, and begin gives it the whole plan", (t) => {
  const lb = planned(t);
  const text = lb.dispatcher("plan-check");
  const { task, ...rest } = argumentsIn(text);
  assert.deepEqual(rest, {
    title: `plan-check-1 (${RUN})`, role: "review", mode: "async", isolation: "worktree", clientRequestId: `${RUN}/plan-check-1`,
    target: { providerInstanceId: "claudeAgent", model: "claude-opus-5-6", options: { effort: "medium" } },
  });
  const skill = /^Read (.+?) and follow it/.exec(task)![1]!;
  assert.match(readFileSync(skill, "utf8"), /name: factory-plan-check[\s\S]*disable-model-invocation: true/);
  assert.match(task, /begin shop\/sums plan-check-1$/);
  assert.match(text, /reports\/plan-check-1\.md/);

  const { dir, instructions } = lb.checker("plan-check-1");
  for (const part of ["Add sums.", "R1: add(1, 2) is 3.", "R1: double(2) is 4.", '"blockedBy":["add"]', "reports/plan-check-1.md", "submit shop/sums plan-check-1"]) {
    assert.ok(instructions.includes(part), part);
  }
  assert.equal(lb.git(dir, "branch", "--show-current"), ""); // detached at the base
  assert.equal(lb.git(dir, "rev-parse", "HEAD"), lb.git(lb.project, "rev-parse", "main"));
});

test("plan-check refuses an incomplete plan before an agent costs money", (t) => {
  const lb = planned(t);
  rmSync(join(lb.runDir, "plan", "double.md"));
  assert.match(lb.factory(lb.project, "plan-check", RUN).text, /PROBLEM[\s\S]*double\.md is missing/);
  assert.equal(existsSync(join(lb.runDir, "plan-checks.json")), false);
});

test("a plan checker can't work in the user's folder or in another project", (t) => {
  const lb = planned(t);
  lb.dispatcher("plan-check");
  assert.match(lb.factory(lb.project, "begin", RUN, "plan-check-1").text, /in your own worktree/);
  const other = join(dirname(lb.project), "other");
  lb.git(dirname(lb.project), "init", "--quiet", "-b", "main", other);
  assert.match(lb.factory(other, "begin", RUN, "plan-check-1").text, /doesn't belong to the project/);
  assert.match(lb.factory(lb.worktree(), "submit", RUN, "plan-check-1").text, /Run "begin" for plan-check-1 first/);
});

test("a plan checker can't hand in changes to the project", (t) => {
  const lb = planned(t);
  lb.dispatcher("plan-check");
  const { dir, submit } = lb.checker("plan-check-1");
  lb.write(dir, { "src/base.mjs": "export const zero = 1;\n" });
  assert.match(submit("Verdict: pass"), /You changed the project/);
  lb.git(dir, "checkout", "--", ".");
  lb.write(dir, { "src/new.mjs": "" });
  assert.match(submit(), /You changed the project/);
  lb.git(dir, "add", ".");
  lb.git(dir, "commit", "--quiet", "-m", "Sneaky");
  assert.match(submit(), /You changed the project/);
  lb.git(dir, "reset", "--quiet", "--hard", "main");
  assert.match(submit(), /ACCEPTED/);
});

test("a report needs a verdict on its first line that fits its findings", (t) => {
  const lb = planned(t);
  lb.dispatcher("plan-check");
  const { submit } = lb.checker("plan-check-1");
  assert.match(submit(), /Missing file/);
  for (const report of ["", "# Report\n\nVerdict: pass", "Verdict: bugs", "Verdict: pass, mostly"]) assert.match(submit(report), /first line of the report/, report);
  assert.match(submit(`Verdict: pass\n\n## Findings\n\n${FINDING}`), /there are findings/);
  assert.match(submit("Verdict: issues\n\n## Findings\n\n- Something is off.\n\n## Notes\n\n1. Nice."), /no numbered finding/);
  assert.match(submit(`Verdict: issues\n\n## Findings\n\n${FINDING}2. Vague.\n3. Also vague.\n   Rule:\n`), /no "Rule:" line[^\n]*: 2, 3/);
  assert.match(lb.dispatcher("summary"), /plan-check-1 \| claude-opus-5-6 \| started/);
  assert.match(submit(`Verdict: issues\r\n\r\n## Findings\r\n\r\n${FINDING.replaceAll("\n", "\r\n")}`), /ACCEPTED/);
  assert.match(submit(), /already closed/);
});

test("the planner fixes the plan after issues, checks it again and starts", (t) => {
  const lb = planned(t);
  lb.dispatcher("plan-check");
  assert.match(lb.checker("plan-check-1").submit(`Verdict: issues\n\n## Findings\n\n${FINDING}`), /ACCEPTED/);
  assert.match(lb.dispatcher("summary"), /plan-check-1 \| claude-opus-5-6 \| issues/);

  lb.write(join(lb.runDir, "plan"), { "add.md": "R1: add(-1, 1) is 0." });
  const again = lb.dispatcher("plan-check");
  assert.equal(argumentsIn(again).clientRequestId, `${RUN}/plan-check-2`);
  assert.doesNotMatch(again, /no longer counts/);
  const second = lb.checker("plan-check-2");
  assert.match(second.instructions, /add\(-1, 1\) is 0/);
  assert.match(second.submit("Verdict: pass\n\n## Notes\n\n1. Notes may have numbers.\n"), /ACCEPTED/);

  assert.match(lb.dispatcher("start"), /Plan check: plan-check-2, pass\./);
  assert.match(lb.factory(lb.project, "plan-check", RUN).text, /has started, so its plan is fixed/);
  const next = lb.dispatcher("next");
  assert.match(next, /START 1 agent/);
  assert.match(next, /tests-1/);
  assert.match(lb.dispatcher("summary"), /plan-check-1 .* issues[\s\S]*plan-check-2 .* pass[\s\S]*tests-1/);
});

test("the plan check can be skipped, and issues don't stop the user from starting", (t) => {
  const skipped = planned(t);
  assert.match(skipped.factory(skipped.project, "summary", RUN).text, /has not started/);
  assert.match(skipped.dispatcher("start"), /Plan check: skipped \(optional\)\./);
  const ignored = planned(t);
  ignored.dispatcher("plan-check");
  ignored.checker("plan-check-1").submit(`Verdict: issues\n\n## Findings\n\n${FINDING}`);
  assert.match(ignored.dispatcher("start"), /Plan check: plan-check-1, issues\./);
});

test("a plan checker that hands in nothing is replaced by another model, and is too late after the start", (t) => {
  const lb = planned(t);
  const model = (name: string) => ({ providerInstanceId: "x", model: name });
  lb.write(dirname(dirname(lb.runDir)), { "models.json": JSON.stringify({ "plan-check": [model("first"), model("second")] }) });
  assert.equal(argumentsIn(lb.dispatcher("plan-check")).target.model, "first");
  const lost = lb.checker("plan-check-1");
  const again = lb.dispatcher("plan-check");
  assert.match(again, /plan-check-1 handed in nothing and no longer counts/);
  assert.equal(argumentsIn(again).target.model, "second");
  assert.match(lost.submit("Verdict: pass"), /already failed/);

  const late = lb.checker("plan-check-2");
  assert.match(lb.dispatcher("start"), /Plan check: plan-check-2, handed in nothing\./);
  assert.match(late.submit("Verdict: pass"), /The run has started/);
  assert.match(lb.dispatcher("next"), /tests-1/);
  assert.equal(lb.factory(late.dir, "stuck", RUN, "plan-check-2", "late").ok, false);
  assert.match(lb.dispatcher("finished", "plan-check-2"), /START 1 agent/); // changes nothing
});

test("a plan checker sees the newest base of the remote, like the feature branch", (t) => {
  const lb = planned(t);
  const root = dirname(lb.project);
  lb.git(root, "clone", "--quiet", "--bare", lb.project, "origin.git");
  lb.git(lb.project, "remote", "add", "origin", join(root, "origin.git"));
  lb.git(root, "clone", "--quiet", "origin.git", "colleague");
  const colleague = join(root, "colleague");
  lb.write(colleague, { "src/new.mjs": "export const one = 1;\n" });
  lb.git(colleague, "add", ".");
  lb.git(colleague, "-c", "user.name=C", "-c", "user.email=c@example.com", "commit", "--quiet", "-m", "New");
  lb.git(colleague, "push", "--quiet");

  lb.dispatcher("plan-check");
  assert.ok(existsSync(join(lb.checker("plan-check-1").dir, "src/new.mjs")));
  lb.dispatcher("start");
  assert.ok(existsSync(join(lb.runDir, "feature-branch", "src/new.mjs")));
});
