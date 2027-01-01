import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { endJob, jobTable, readUsage } from "../skills/factory/scripts/metrics.ts";
import { Run, type Job, type State } from "../skills/factory/scripts/run.ts";
import { ADD, lab, RUN, spec, ticket } from "./lab.ts";

/** With dsh, the script makes the worktrees of the agents. */
function dshLab(t: TestContext) {
  const lb = lab(t);
  lb.write(dirname(dirname(lb.runDir)), { "config.json": '{ "harness": "dsh" }' });
  const state = (): State => JSON.parse(readFileSync(join(lb.runDir, "state.json"), "utf8"));
  const refs = () => lb.git(lb.project, "for-each-ref", "--format=%(refname)", "refs/factory");
  const ours = () => lb.git(lb.project, "worktree", "list", "--porcelain").split("\n").filter((line) => line.startsWith("worktree ") && line.includes("/home/"));
  const begin = () => lb.plan([ticket("add")], { add: spec("add", "add", "add(1, 2) === 3"), feature: spec("add", "add", "add(2, 2) === 4") });
  return { ...lb, state, refs, ours, begin };
}

test("a finished run removes its refs and worktrees, and keeps its records and numbers", (t) => {
  const lb = dshLab(t);
  lb.begin();
  lb.dispatcher("started", "add-code-1", "child");
  assert.match(lb.dispatcher("finished", "add-code-1"), /add-code-2/); // handed in nothing
  lb.done("add-code-2", lb.code({ "src/add.mjs": ADD }));
  assert.equal(lb.refs(), "refs/factory/sums/add");
  assert.match(lb.dispatcher("status"), /^Run shop\/sums: running\. Time since the start: \d+\.\d min so far\. 0 of 1 tickets merged\. Open jobs: add-review-1\./);
  assert.match(lb.factory(lb.project, "finished", RUN, "add-code-2", "--tokens", "many").text, /--tokens must be a number/);
  lb.dispatcher("finished", "add-code-2", "--tokens", "1200", "--cost-usd", "0.05"); // also after the job was closed
  const end = lb.done("add-review-1", lb.review("add-review-1", "Verdict: pass"));
  assert.match(end, /^DONE[\s\S]*\| Role \| Jobs \| Failures \| Agent time \|/);

  assert.equal(lb.refs(), "");
  assert.deepEqual(lb.ours(), []);
  assert.deepEqual(readdirSync(join(lb.runDir, "worktrees")), []);
  assert.equal(existsSync(join(lb.runDir, "feature-branch")), false);
  for (const file of ["state.json", "plan/plan.json", "reports/add-review-1.md"]) assert.ok(existsSync(join(lb.runDir, file)), file);
  assert.match(lb.git(lb.project, "show", "factory/sums:src/add.mjs"), /a \+ b/);

  const { createdAt, startedAt, finishedAt, jobs } = lb.state();
  assert.ok(Date.parse(createdAt!) <= Date.parse(startedAt!) && Date.parse(startedAt!) < Date.parse(finishedAt!));
  const job = (id: string) => jobs.find((j) => j.id === id)!;
  assert.deepEqual([job("add-code-1").state, job("add-code-1").retries, job("add-code-1").durationMs], ["failed", 0, undefined]); // it never began
  const coder = job("add-code-2");
  assert.deepEqual([coder.retries, coder.fixRounds, coder.tokens, coder.costUsd], [1, 0, 1200, 0.05]);
  assert.equal(coder.durationMs, Date.parse(coder.submittedAt!) - Date.parse(coder.startedAt!));

  const text = lb.dispatcher("summary");
  assert.match(text, /^Run shop\/sums: done\. Time since the start: \d+\.\d min\. 1 of 1 tickets merged\.\n/);
  assert.match(text, /\| tests \| 1 \| 0 \| \d+\.\d min \| - \| - \|\n\| code \| 2 \| 1 \| \d+\.\d min \| at least 1200 \| at least \$0\.050 \|\n\| review \| 1 \| 0 .*\n\| All \| 4 \| 1 \|/);
  assert.match(text, /\| add \| merged \| 0 \|/);
  assert.equal(lb.dispatcher("status"), text);

  assert.match(lb.dispatcher("clean"), /removed 0 worktree\(s\) and 0 ref\(s\)[\s\S]*The branch factory\/sums is still there/);
  assert.match(lb.dispatcher("next"), /^DONE/); // cleaning a finished run doesn't give it up
  lb.dispatcher("clean", "--all");
  assert.equal(existsSync(lb.runDir), false);
});

test("clean gives up a run, tells agents to stop, and says which work is lost", (t) => {
  const lb = dshLab(t);
  lb.begin();
  const { dir } = lb.agent("add-code-1", lb.code({ "src/add.mjs": ADD }));
  const sha = lb.git(dir, "rev-parse", "HEAD");
  lb.dispatcher("finished", "add-code-1");
  lb.dispatcher("started", "add-review-1", `cli-${process.pid}`); // a process that is alive
  assert.match(lb.factory(lb.project, "clean", RUN).text, /PROBLEM: add-review-1 still runs as process/);
  assert.match(lb.factory(lb.project, "clean", RUN, "--prune").text, /^Usage/);
  assert.equal(lb.refs(), "refs/factory/sums/add");
  lb.dispatcher("started", "add-review-1", "child-7");
  assert.ok(lb.ours().length >= 2);

  const text = lb.dispatcher("clean");
  assert.match(text, /removed 2 worktree\(s\) and 1 ref\(s\)\. Plan, state and reports are still in/);
  assert.match(text, /Stop them in your harness: add-review-1 \(child-7\)/);
  assert.ok(text.includes(`- add: ${sha}`), text);
  assert.equal(lb.refs(), "");
  assert.deepEqual(lb.ours(), []);
  assert.ok(existsSync(dir)); // not made by the script
  for (const args of [["begin", RUN, "add-review-1"], ["submit", RUN, "add-review-1"], ["next", RUN]]) {
    assert.match(lb.factory(dir, ...args).text, /was given up and cleaned/);
  }
  assert.match(lb.dispatcher("status"), /^Run shop\/sums: given up\. [\s\S]*add-review-1 \| inherit \| failed/);

  assert.match(lb.dispatcher("clean", "--purge"), /and .*home\/shop\/sums\./); // a second time is fine
  assert.equal(existsSync(lb.runDir), false);
  assert.match(lb.factory(lb.project, "clean", RUN).text, /There is no run shop\/sums/);
  assert.ok(lb.git(lb.project, "branch", "--list", "factory/sums")); // may hold merged tickets
});

test("clean also takes a run that is only planned, and no other folder", (t) => {
  const lb = lab(t);
  assert.ok(lb.factory(lb.project, "new", "sums").ok);
  assert.match(lb.dispatcher("clean"), /removed 0 worktree/);
  assert.ok(existsSync(join(lb.runDir, "plan", "plan.json")));
  lb.dispatcher("clean", "--purge");
  assert.equal(existsSync(lb.runDir), false);
  for (const id of ["../shop", "./shop"]) assert.throws(() => new Run(id), /is not a run/);
  assert.ok(existsSync(join(lb.project, "src/base.mjs")));
});

test("the cli harness records the tokens and the cost that a program prints", (t) => {
  const lb = lab(t);
  const home = dirname(dirname(lb.runDir));
  lb.write(home, {
    "agent.mjs": 'console.log(JSON.stringify({ type: "result", total_cost_usd: 0.25, usage: { input_tokens: 10, cache_read_input_tokens: 30, output_tokens: 2 } }));\n',
    "config.json": JSON.stringify({ harness: "cli", cli: { commands: { tests: ["node", join(home, "agent.mjs")] } } }),
  });
  assert.ok(lb.factory(lb.project, "new", "sums").ok);
  lb.write(join(lb.runDir, "plan"), {
    "plan.json": JSON.stringify({ title: "Sums", github: false, verify: ["git --version"], test: "node --test {files}", tickets: [ticket("add")] }), "feature.md": "Sums.", "add.md": "Add.",
  });
  lb.dispatcher("start");
  assert.match(lb.dispatcher("run"), /^tests-1 starts[\s\S]*STOPPED|^STOPPED/);
  const { jobs }: State = JSON.parse(readFileSync(join(lb.runDir, "state.json"), "utf8"));
  assert.deepEqual(jobs.map((j) => [j.id, j.retries, j.tokens, j.costUsd]), [["tests-1", 0, 42, 0.25], ["tests-2", 1, 42, 0.25]]);
  assert.match(lb.dispatcher("status"), /^Run shop\/sums: stopped\.[\s\S]*\| tests \| 2 \| 2 \| - \| 84 \| \$0\.50 \|/);
});

test("usage is read from the last line that has it, and old jobs still show their time", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "factory-log-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const log = join(dir, "x.log");
  assert.deepEqual(readUsage(log), {});
  for (const [text, usage] of [["hello\n{broken\n{}\n", {}], ['{"tokens": 1}\n{"tokens": 5, "costUsd": 0.1}\n{"other": 1}\nEnded', { tokens: 5, costUsd: 0.1 }], ['{"tokens": -1, "costUsd": "free"}', {}]] as const) {
    writeFileSync(log, text);
    assert.deepEqual(readUsage(log), usage);
  }
  const old: Job = { id: "a-code-1", role: "code", target: { providerInstanceId: "pi", model: "m" }, state: "closed", startedAt: "2026-12-30T10:00:00Z", submittedAt: "2026-12-30T10:01:30Z" };
  assert.match(jobTable([old]), /\| a-code-1 \| m \| done \| 1\.5 min \| - \| - \|$/);
  const lost: Job = { ...old, state: "started", submittedAt: undefined };
  endJob(lost, "failed");
  assert.equal(lost.durationMs, Date.parse(lost.finishedAt!) - Date.parse(lost.startedAt!));
});
