/** A small real project and one factory run in it, for tests that play every agent. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { TestContext } from "node:test";
import type { Plan } from "../skills/factory/scripts/run.ts";

const SCRIPT = join(import.meta.dirname, "..", "skills", "factory", "scripts", "factory.ts");
export const RUN = "shop/sums";

export function lab(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "factory-"));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 5 }));
  const env: NodeJS.ProcessEnv = { ...process.env, FACTORY_HOME: join(root, "home") };
  delete env.NODE_TEST_CONTEXT; // or the project's own "node --test" would report to this one
  const project = join(root, "shop");
  const exec = (program: string, args: string[], cwd: string) => spawnSync(program, args, { cwd, env, encoding: "utf8" });
  const git = (cwd: string, ...args: string[]) => {
    const result = exec("git", args, cwd);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  const factory = (cwd: string, ...args: string[]) => {
    const result = exec(process.execPath, [SCRIPT, ...args], cwd);
    return { ok: result.status === 0, text: result.stdout + result.stderr };
  };
  const write = (dir: string, files: Record<string, string>) => {
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      writeFileSync(join(dir, file), text);
    }
  };
  const runDir = join(root, "home", RUN);

  write(project, { "src/base.mjs": "export const zero = 0;\n", "test/base.test.mjs": spec("base", "zero", "zero === 0") });
  git(root, "init", "--quiet", "-b", "main", project);
  git(project, "config", "user.name", "Test");
  git(project, "config", "user.email", "test@example.com");
  git(project, "add", ".");
  git(project, "commit", "--quiet", "-m", "Start");

  let count = 0;
  const worktree = () => {
    const dir = join(root, `agent-${++count}`);
    git(project, "worktree", "add", "--quiet", "-b", `agent-${count}`, dir);
    return dir;
  };
  const dispatcher = (...args: string[]) => {
    const result = factory(project, args[0]!, RUN, ...args.slice(1));
    assert.ok(result.ok, result.text);
    return result.text;
  };
  /** Starts a job in its own worktree, does the work, hands in, and lets the dispatcher report it. */
  const agent = (job: string, work: (dir: string, instructions: string) => void) => {
    dispatcher("started", job, `task-${job}`);
    const dir = worktree();
    const begun = factory(dir, "begin", RUN, job);
    assert.ok(begun.ok, begun.text);
    work(dir, begun.text);
    const handIn = factory(dir, "submit", RUN, job);
    return { dir, handIn, instructions: begun.text };
  };
  const done = (job: string, work: (dir: string, instructions: string) => void) => {
    const { handIn } = agent(job, work);
    assert.ok(handIn.ok, handIn.text);
    return dispatcher("finished", job);
  };
  const code = (files: Record<string, string>) => (dir: string) => {
    write(dir, files);
    git(dir, "add", ".");
    git(dir, "commit", "--quiet", "-m", "Work");
  };
  const review = (job: string, report: string, proofs: Record<string, string> = {}) => () => {
    write(runDir, { [`reports/${job}.md`]: report });
    write(join(runDir, "suites", job), proofs);
  };
  const plan = (tickets: Plan["tickets"], suites: Record<string, string>, overrides: Partial<Plan> = {}) => {
    assert.ok(factory(project, "new", "sums").ok);
    write(join(runDir, "plan"), {
      "plan.json": JSON.stringify({ title: "Sums", base: "main", github: false, setup: null, verify: ["node --test"], test: "node --test {files}", ...overrides, tickets }),
      "feature.md": "Add sums.",
      ...Object.fromEntries(tickets.map((x) => [`${x.key}.md`, `Build ${x.key}.`])),
    });
    dispatcher("start");
    const text = dispatcher("next");
    assert.match(text, /tests-1/);
    return done("tests-1", () => { for (const [name, body] of Object.entries(suites)) write(join(runDir, "suites", name), { [`test/${name}.test.mjs`]: body }); });
  };
  return { project, runDir, git, factory, write, dispatcher, agent, done, code, review, plan, worktree };
}

export const spec = (module: string, name: string, truth: string) =>
  `import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { ${name} } from "../src/${module}.mjs";\ntest("${module}", () => assert.ok(${truth}));\n`;
export const ticket = (key: string, blockedBy: string[] = []) => ({ key, title: `Add ${key}`, files: [`src/${key}.mjs`], blockedBy });
export const ADD = "export const add = (a, b) => a + b;\n";
