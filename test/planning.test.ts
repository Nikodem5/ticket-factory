import assert from "node:assert/strict";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { pickTarget, planProblems, type Job, type Plan, type Target } from "../skills/factory/scripts/run.ts";
import { lab, RUN, spec, ticket } from "./lab.ts";

test("agents can't work in the user's folder, and broken plans don't start", (t) => {
  const lb = lab(t);
  assert.ok(lb.factory(lb.project, "new", "sums").ok);
  const empty = lb.factory(lb.project, "start", RUN);
  assert.equal(empty.ok, false);
  assert.match(empty.text, /no title/);
  rmSync(lb.runDir, { recursive: true });
  lb.git(lb.project, "worktree", "prune");
  lb.write(lb.project, { "notes.txt": "mine\n" });
  lb.plan([ticket("add")], { add: spec("add", "add", "add(1, 2) === 3"), feature: spec("add", "add", "add(2, 2) === 4") });
  assert.match(lb.factory(lb.project, "begin", RUN, "add-code-1").text, /in your own worktree/);
  assert.equal(readFileSync(join(lb.project, "notes.txt"), "utf8"), "mine\n");
});

test("finds plans that can't work", () => {
  const plan: Plan = { title: "x", base: "main", github: false, setup: null, verify: ["v"], test: "t {files}",
    tickets: [{ ...ticket("a"), files: ["src/**"] }, { ...ticket("b"), files: ["src/b.ts"] }, ticket("c", ["d"]), ticket("d", ["c"])] };
  const problems = planProblems(plan, ["src/deep/file.ts"], () => true);
  assert.equal(problems.filter((p) => /a and b can run at the same time/.test(p)).length, 1);
  assert.equal(problems.filter((p) => /blocks itself/.test(p)).length, 2);
  const tidy = { ...plan, tickets: [plan.tickets[0]!, { ...plan.tickets[1]!, blockedBy: ["a"] }] };
  assert.deepEqual(planProblems(tidy, ["src/deep/file.ts"], () => true), []);
});

test("spreads coding jobs over the models and avoids the one that just failed", () => {
  const [a, b] = [{ providerInstanceId: "x", model: "a" }, { providerInstanceId: "x", model: "b" }] as [Target, Target];
  const job = (target: Target) => ({ role: "code", target }) as Job;
  assert.equal(pickTarget([a, b], []), a);
  assert.equal(pickTarget([a, b], [job(a)]), b);
  assert.equal(pickTarget([a, b], [job(a), job(b)]), a);
  assert.equal(pickTarget([a, b], [job(b)], a), b);
  assert.equal(pickTarget([a], [job(a)], a), a);
});
