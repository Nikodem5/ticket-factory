import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { cliCommand, HARNESSES, harness, showCommand, usableTargets, type Work } from "../skills/factory/scripts/harnesses.ts";
import type { State, Target } from "../skills/factory/scripts/run.ts";
import { ADD, lab, RUN, spec, ticket } from "./lab.ts";

const OPUS: Target = { providerInstanceId: "claudeAgent", model: "claude-opus-5-6", options: { effort: "medium" } };
const PI: Target = { providerInstanceId: "pi", model: "deepseek/deepseek-flash", options: { thinking: "high" } };
const GEMINI: Target = { providerInstanceId: "antigravity", model: "gemini-helium", options: { thought_level: "low" } };
const work = (target: Target): Work => ({ id: "add-code-1", run: RUN, role: "code", target, prompt: 'Say "hi".\nThen stop.', folder: "/trees/add-code-1", exec: "node factory.ts exec shop/sums add-code-1" });
const launch = { run: RUN, title: "Factory: Sums", project: "/shop", target: PI, message: "Dispatch this.", drive: "node factory.ts run shop/sums" };
const json = (text: string) => JSON.parse(/```\n([\s\S]*?)\n```/.exec(text)![1]!);

/** A lab with a written plan and its own ~/.factory/config.json. */
function planned(t: TestContext, config?: unknown, tickets = [ticket("add")]) {
  const lb = lab(t);
  const home = dirname(dirname(lb.runDir));
  if (config !== undefined) lb.write(home, { "config.json": typeof config === "string" ? config : JSON.stringify(config) });
  assert.ok(lb.factory(lb.project, "new", "sums").ok);
  lb.write(join(lb.runDir, "plan"), {
    "plan.json": JSON.stringify({ title: "Sums", base: "main", github: false, setup: null, verify: ["node --test"], test: "node --test {files}", tickets }),
    "feature.md": "Add sums.", ...Object.fromEntries(tickets.map((x) => [`${x.key}.md`, `R1: build ${x.key}.`])),
  });
  const state = (): State => JSON.parse(readFileSync(join(lb.runDir, "state.json"), "utf8"));
  const worktrees = () => lb.git(lb.project, "worktree", "list", "--porcelain").split("\n").filter((line) => line.startsWith("worktree "));
  return { ...lb, home, state, worktrees };
}

// ---------------------------------------------------------------- what each adapter prints

test("t3-code launches a thread and delegates with the exact model", () => {
  const h = harness("t3-code");
  assert.deepEqual(json(h.launch(launch)), {
    title: "Factory: Sums", modelSelection: { instanceId: "pi", model: "deepseek/deepseek-flash", options: { thinking: "high" } },
    workspaceStrategy: { type: "root" }, clientRequestId: `${RUN}/dispatch`, message: "Dispatch this.",
  });
  assert.match(h.launch(launch), /^Now call t3_thread_launch with exactly these arguments:/);
  assert.deepEqual(json(h.delegate(work(PI))), {
    title: `add-code-1 (${RUN})`, role: "implementation", mode: "async", isolation: "worktree", clientRequestId: `${RUN}/add-code-1`, target: PI, task: work(PI).prompt,
  });
});

test("claude-code uses the Agent tool and stays in the session", () => {
  const h = harness("claude-code");
  assert.match(h.launch(launch), /in this session[\s\S]*Dispatch this\.[\s\S]*claude --model haiku/);
  assert.doesNotMatch(h.launch(launch) + h.delegate(work(OPUS)), /t3_|delegate_task/);
  assert.deepEqual(json(h.delegate(work(OPUS))), {
    description: `add-code-1 (${RUN})`, subagent_type: "general-purpose", model: "opus", effort: "medium", isolation: "worktree", run_in_background: true, prompt: work(OPUS).prompt,
  });
  for (const model of ["sonnet", "haiku"]) assert.equal(json(h.delegate(work({ ...OPUS, model: `claude-${model}-5-6` }))).model, model);
});

test("antigravity uses invoke_subagent with a branch of its own", () => {
  const h = harness("antigravity");
  assert.match(h.launch(launch), /in this session[\s\S]*Dispatch this\./);
  const sent = (model: string) => json(h.delegate(work({ ...GEMINI, model }))).Subagents[0];
  assert.deepEqual(sent("inherit"), { TypeName: "self", Role: `Coder: add-code-1 (${RUN})`, Workspace: "branch", Model: "inherit", Prompt: work(GEMINI).prompt });
  assert.equal(sent("gemini-3-pro").Model, "pro");
  assert.equal(sent("gemini-3-flash").Model, "flash");
  assert.equal(sent("gemini-3-flash-lite").Model, "flash_lite");
});

test("dsh uses its subagent tool in a prepared folder, or the headless profile", () => {
  const h = harness("dsh");
  assert.match(h.launch(launch), /in this session[\s\S]*Dispatch this\./);
  const text = h.delegate(work({ providerInstanceId: "dsh", model: "inherit" }));
  assert.deepEqual(json(text), { description: `add-code-1 (${RUN})`, cwd: "/trees/add-code-1", prompt: work(PI).prompt });
  assert.match(text, /dsh --profile headless[\s\S]*exec shop\/sums add-code-1$/);
  const routed = json(h.delegate(work({ providerInstanceId: "dsh", model: "deepseek/deepseek-flash", options: { effort: "high" } })));
  assert.deepEqual([routed.provider, routed.model, routed.reasoning_effort], ["deepseek", "deepseek-flash", "high"]);
});

test("cli prints factory commands and no agent tools", () => {
  const h = harness("cli");
  assert.match(h.launch(launch), /run shop\/sums/);
  assert.equal(h.delegate(work(PI)), "```\nnode factory.ts exec shop/sums add-code-1\n```");
});

test("a harness only gets models that it can start", () => {
  const list = [PI, OPUS, GEMINI];
  const models = (name: string) => usableTargets(harness(name), "code", list).map((target) => target.model);
  assert.deepEqual(models("t3-code"), list.map((target) => target.model));
  assert.deepEqual(models("claude-code"), ["claude-opus-5-6"]);
  assert.deepEqual(models("antigravity"), ["inherit"]); // helium is none of its sizes
  assert.deepEqual(models("dsh"), ["inherit"]);
  assert.deepEqual(models("cli"), list.map((target) => target.model));
  assert.throws(() => usableTargets(harness("cli"), "code", [{ providerInstanceId: "codex", model: "x" }]), /no command for the role "code"/);
});

test("the cli commands carry model, effort and the folders outside the worktree", () => {
  const build = (target: Target) => cliCommand(work(target), "/runs/sums", "/shop/.git");
  const claude = build(OPUS);
  assert.deepEqual([claude.program, ...claude.args], ["claude", "-p", "--model", "claude-opus-5-6", "--effort", "medium", "--permission-mode", "auto", "--permission-prompts", "none", "--add-dir", "/runs/sums"]);
  assert.equal(claude.input, work(OPUS).prompt);
  assert.equal(claude.cwd, "/trees/add-code-1");
  assert.deepEqual(build(PI).args, ["-p", "--model", "deepseek/deepseek-flash", "--thinking", "high"]);
  const agy = build(GEMINI);
  assert.equal(agy.args.at(-1), work(GEMINI).prompt);
  assert.equal(agy.input, "");
  const dsh = build({ providerInstanceId: "dsh", model: "inherit" });
  assert.deepEqual([dsh.program, ...dsh.args].slice(0, 3), ["dsh", "--profile", "headless"]);
  assert.ok(dsh.args.includes("/shop/.git") && dsh.args.at(-1) === "-");
  assert.match(showCommand(claude), /^cd "\/trees\/add-code-1"\nclaude -p .*\nstdin: "Say/);
});

// ---------------------------------------------------------------- choosing one

test("unknown harnesses and broken configs are refused, and the environment wins over the file", (t) => {
  assert.throws(() => harness("toString"), /Unknown harness "toString"\. Use one of: t3-code, claude-code, antigravity, dsh, cli\./);
  const lb = planned(t, { harness: "cursor" });
  const refused = lb.factory(lb.project, "start", RUN);
  assert.equal(refused.ok, false);
  assert.match(refused.text, /PROBLEM: Unknown harness "cursor"/);
  assert.equal(existsSync(join(lb.runDir, "feature-branch")), false);
  for (const [config, problem] of [["{", /not valid JSON/], ["[]", /must contain an object/], [{ cli: { commands: { pi: "pi -p" } } }, /must be a list of strings/], [{ cli: { timeoutMinutes: 0 } }, /above 0/]] as const) {
    lb.write(lb.home, { "config.json": typeof config === "string" ? config : JSON.stringify(config) });
    assert.match(lb.factory(lb.project, "start", RUN).text, problem);
  }

  const before = process.env.FACTORY_HARNESS;
  process.env.FACTORY_HARNESS = "claude-code"; // lab copies the environment
  t.after(() => { if (before === undefined) delete process.env.FACTORY_HARNESS; else process.env.FACTORY_HARNESS = before; });
  const env = planned(t, { harness: "cursor" });
  assert.match(env.dispatcher("start"), /in this session/);
  assert.equal(env.state().harness, "claude-code");
});

test("a run keeps its harness, and runs from before the choice belong to T3 Code", (t) => {
  const lb = planned(t, { harness: "claude-code" });
  assert.match(lb.dispatcher("plan-check"), /^Call the Agent tool with exactly these arguments:/);
  lb.dispatcher("start");
  lb.write(lb.home, { "config.json": '{ "harness": "antigravity" }' });
  const text = lb.dispatcher("next");
  assert.match(text, /^START 1 agent\(s\)\. For each one, call the Agent tool with exactly these arguments, then run the command below them with the agent id you got\./);
  assert.equal(json(text).model, "opus");
  assert.match(lb.factory(lb.project, "run", RUN).text, /was started with the claude-code harness/);

  const { harness: _, ...old } = lb.state();
  writeFileSync(join(lb.runDir, "state.json"), JSON.stringify(old));
  assert.match(lb.dispatcher("next"), /call delegate_task with exactly these arguments/);
});

test("dsh gets a worktree from the script, which is removed when the job is over", (t) => {
  const lb = planned(t, { harness: "dsh" });
  lb.dispatcher("start");
  const { cwd } = json(lb.dispatcher("next"));
  assert.ok(existsSync(join(cwd, "src/base.mjs")));
  assert.equal(lb.git(cwd, "branch", "--show-current"), "");
  lb.dispatcher("started", "tests-1", "child");
  assert.ok(lb.factory(cwd, "begin", RUN, "tests-1").ok);
  assert.match(lb.dispatcher("finished", "tests-1"), /tests-2/);
  assert.equal(existsSync(cwd), false);
  assert.ok(existsSync(json(lb.dispatcher("next")).cwd));
});

// ---------------------------------------------------------------- the cli harness, with a program that plays all agents

const FAKE = `
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
const [model, runDir] = process.argv.slice(2);
const begin = /^node ".*$/m.exec(readFileSync(0, "utf8"))[0];
const job = begin.split(" ").pop();
const sh = (command) => execSync(command, { encoding: "utf8" });
const write = (file, text) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); };
console.log("I am", model, "and do", job);
if (model === "lazy") process.exit(3);
const text = sh(begin);
const suites = ${JSON.stringify({ add: spec("add", "add", "add(1, 2) === 3"), double: spec("double", "double", "double(2) === 4"), feature: spec("add", "add", "add(2, 2) === 4") })};
const code = { add: ${JSON.stringify(ADD)}, double: "export const double = (a) => a * 2;\\n" };
if (job.startsWith("plan-check")) write(join(runDir, "reports", job + ".md"), "Verdict: pass\\n");
else if (job.startsWith("tests")) for (const [name, body] of Object.entries(suites)) write(join(runDir, "suites", name, "test", name + ".test.mjs"), body);
else if (job.includes("-review-")) {
  if (job === "add-review-1") {
    write(join(runDir, "reports", job + ".md"), "Verdict: bugs\\n\\nNo strings.");
    write(join(runDir, "suites", job, "test/strings.test.mjs"), ${JSON.stringify(spec("add", "add", 'add("1", 2) === 3'))});
  } else write(join(runDir, "reports", job + ".md"), "Verdict: pass\\n");
} else {
  const key = job.split("-")[0];
  write("src/" + key + ".mjs", text.includes("# Solve this now") ? "export const add = (a, b) => Number(a) + Number(b);\\n" : code[key]);
  sh("git add . && git commit --quiet -m Work");
}
console.log(sh(begin.replace(" begin ", " submit ")));
`;

function fakeCli(t: TestContext) {
  const lb = planned(t, undefined, [ticket("add"), ticket("double")]);
  const fake = join(lb.home, "fake.mjs");
  lb.write(lb.home, {
    "fake.mjs": FAKE,
    "config.json": JSON.stringify({ harness: "cli", cli: { commands: { fake: ["node", fake, "{model}", "{run}"] }, timeoutMinutes: 2 } }),
    "models.json": JSON.stringify(Object.fromEntries(["plan-check", "tests", "code", "review"].map((role) =>
      [role, [...(role === "code" ? [{ providerInstanceId: "fake", model: "lazy" }] : []), { providerInstanceId: "fake", model: "busy" }]]))),
  });
  return lb;
}

test("the cli harness takes a plan to a finished branch without a dispatcher", (t) => {
  const lb = fakeCli(t);
  assert.match(lb.dispatcher("plan-check"), /^Run this command in the background:[\s\S]*exec shop\/sums plan-check-1/);
  const checked = lb.dispatcher("exec", "plan-check-1");
  assert.match(checked, /plan-check-1 \| busy \| pass/);
  assert.match(lb.factory(lb.project, "exec", RUN, "plan-check-1").text, /already closed/);

  assert.match(lb.dispatcher("start"), /run this command in the background[\s\S]*factory\.ts" run shop\/sums/);
  assert.match(lb.dispatcher("next"), /^START 1 agent\(s\): tests-1\.[\s\S]*run shop\/sums/);
  const done = lb.dispatcher("run");
  assert.match(done, /DONE\. The feature is on the local branch factory\/sums/);
  const { jobs, tickets } = lb.state();
  // Every second coder is the lazy one, and the other model takes over.
  assert.ok(jobs.some((j) => j.target.model === "lazy" && j.state === "failed"));
  assert.ok(jobs.every((j) => j.state === "closed" || j.state === "failed"));
  assert.equal(tickets.find((x) => x.key === "add")!.rounds, 1);
  assert.match(jobs.find((j) => j.id === "tests-1")!.taskId!, /^cli-\d+$/);
  assert.match(lb.git(lb.project, "show", "factory/sums:src/add.mjs"), /Number\(a\)/);
  assert.match(lb.git(lb.project, "show", "factory/sums:src/double.mjs"), /a \* 2/);

  // Nothing is left behind except the branch and the output of the agents.
  assert.equal(lb.worktrees().length, 1);
  assert.deepEqual(readdirSync(join(lb.runDir, "worktrees")), []);
  assert.match(readFileSync(join(lb.runDir, "logs", "tests-1.log"), "utf8"), /^cd [\s\S]*I am busy and do tests-1[\s\S]*ACCEPTED[\s\S]*Ended with exit code 0/);
  assert.match(lb.dispatcher("run"), /^DONE/);
});

test("a dry run shows the commands and changes nothing", (t) => {
  const lb = fakeCli(t);
  lb.dispatcher("start");
  const before = lb.state();
  const text = lb.dispatcher("run", "--dry-run");
  assert.match(text, /^# tests-1\ncd ".*worktrees\/tests-1"\nnode .*fake\.mjs.* busy .*\nstdin: "Read /);
  assert.deepEqual(lb.state(), before);
  assert.equal(existsSync(join(lb.runDir, "worktrees")), false);
  assert.match(lb.factory(lb.project, "run", RUN, "--dryrun").text, /^Usage/);
});

test("run picks up after an interruption, and a missing program is a clear problem", (t) => {
  const lb = fakeCli(t);
  lb.dispatcher("start");
  lb.dispatcher("next");
  lb.dispatcher("started", "tests-1", `cli-${process.pid}`); // a process that is alive
  assert.match(lb.factory(lb.project, "run", RUN).text, new RegExp(`tests-1 still runs as process ${process.pid}`));

  lb.dispatcher("started", "tests-1", "cli-999999999");
  lb.write(lb.home, { "config.json": JSON.stringify({ harness: "cli", cli: { commands: { fake: ["no-such-agent"] } } }) });
  const missing = lb.factory(lb.project, "run", RUN);
  assert.equal(missing.ok, false);
  assert.match(missing.text, /"no-such-agent" isn't installed/);
  const { jobs } = lb.state();
  assert.deepEqual(jobs.map((j) => [j.id, j.state]), [["tests-1", "failed"], ["tests-2", "new"]]);
});

test("an agent behind a start script that hangs is stopped", (t) => {
  const lb = fakeCli(t);
  const windows = process.platform === "win32"; // npm installs programs as .cmd files there
  const shim = join(lb.home, windows ? "hang.cmd" : "hang");
  writeFileSync(join(lb.home, "hang.mjs"), 'console.log("waiting", process.argv[2]); setInterval(() => {}, 1000);\n');
  writeFileSync(shim, windows ? '@node "%~dp0hang.mjs" %*\r\n' : '#!/bin/sh\nexec node "$(dirname "$0")/hang.mjs" "$@"\n', { mode: 0o755 });
  lb.write(lb.home, { "config.json": JSON.stringify({ harness: "cli", cli: { commands: { fake: [shim, "two words"] }, timeoutMinutes: 0.05 } }) });
  lb.dispatcher("start");
  lb.dispatcher("next");
  assert.match(lb.dispatcher("exec", "tests-1"), /^START 1 agent\(s\): tests-2/);
  assert.match(readFileSync(join(lb.runDir, "logs", "tests-1.log"), "utf8"), /waiting two words[\s\S]*Stopped after 0\.05 minutes/);
  assert.equal(existsSync(join(lb.runDir, "worktrees", "tests-1")), false);
});

test("all five harnesses are registered under their own name", () => {
  assert.deepEqual(Object.entries(HARNESSES).map(([name, h]) => name === h.name && name), ["t3-code", "claude-code", "antigravity", "dsh", "cli"]);
});
