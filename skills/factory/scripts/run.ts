/** Files, state and plan of one factory run. Everything lives outside the project, in ~/.factory/<project>/<name>. */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, posix } from "node:path";

export type Role = "plan-check" | "dispatch" | "tests" | "code" | "review";

export interface Target { providerInstanceId: string; model: string; options?: Record<string, string | boolean> }

export interface PlanTicket { key: string; title: string; files: string[]; blockedBy: string[] }

export interface Plan {
  title: string;
  base: string;
  github: boolean;
  setup: string | null;
  quickVerify?: string[];
  verify: string[];
  test: string;
  tickets: PlanTicket[];
}

export interface Ticket extends PlanTicket {
  issue?: number;
  state: "waiting" | "coding" | "reviewing" | "merged" | "stopped";
  /** Fix rounds used so far. */
  rounds: number;
  /** Jobs in a row that ended without a submission. */
  failures: number;
  /** Names of the test folders that are copied into the project and locked. */
  suites: string[];
  /** Suites unlocked via `retry --unlock-tests` so the coder can edit them. */
  unlockedSuites?: string[];
  /** Last submitted commit. */
  sha?: string;
  /** User decisions recorded across retries; preserved across fix rounds. */
  decisions?: string[];
  /** What the next coder has to solve. */
  problem?: string;
  /** Why it stopped. */
  why?: string;
}

/** Only known when an agent's program or the dispatcher reports it. */
export interface Usage {
  /** All tokens, including cached ones. */
  tokens?: number;
  costUsd?: number;
}

export interface Job extends Usage {
  id: string;
  role: Exclude<Role, "dispatch">;
  ticket?: string;
  target: Target;
  state: "new" | "started" | "submitted" | "closed" | "failed";
  taskId?: string;
  verdict?: "pass" | "bugs" | "issues";
  stuck?: string;
  sha?: string;
  startedAt?: string;
  submittedAt?: string;
  finishedAt?: string;
  durationMs?: number;
  /** Jobs just before this one, for the same work, that handed in nothing. */
  retries?: number;
  /** The fix round of its ticket that this job belongs to. */
  fixRounds?: number;
}

export interface State {
  project: string;
  /** What starts the agents. Missing in runs from before there was a choice. */
  harness?: string;
  branch: string;
  plan: Plan;
  issue?: number;
  tests: "waiting" | "writing" | "done" | "stopped";
  testsWhy?: string;
  tickets: Ticket[];
  jobs: Job[];
  /** When the plan was begun, the run was started, and the last ticket and the feature tests were through. */
  createdAt?: string;
  startedAt?: string;
  finishedAt?: string;
  /** When "clean" removed its worktrees and refs. A run that wasn't done is given up with that. */
  cleanedAt?: string;
  done?: string;
}

export class Problem extends Error {}

export const HOME = process.env.FACTORY_HOME ?? join(homedir(), ".factory");
const slash = (path: string) => path.replaceAll("\\", "/");

export function sh(command: string, cwd: string) {
  const result = spawnSync(command, { cwd, shell: true, encoding: "utf8", maxBuffer: 1 << 28 });
  return { ok: result.status === 0, output: `${result.stdout ?? ""}${result.stderr ?? ""}`.trim() };
}

export function tool(program: string, args: string[], cwd: string): string {
  const result = spawnSync(program, args, { cwd, encoding: "utf8", maxBuffer: 1 << 28 });
  if (result.status !== 0) throw new Problem(`${program} ${args.join(" ")}\n${result.stderr || result.stdout || result.error?.message}`);
  return result.stdout.trim();
}

export const git = (cwd: string, ...args: string[]) => tool("git", args, cwd);

/** The end of a long output, where test runners put their summary. */
export const tail = (text: string, lines = 60) => text.split("\n").slice(-lines).join("\n");

export class Run {
  readonly id: string;
  readonly dir: string;

  constructor(id: string) {
    if (!/^(?!\.\.?\/)[\w.-]+\/[a-z0-9-]+$/.test(id)) throw new Problem(`"${id}" is not a run. Expected project/name, for example shop/gift-cards.`);
    this.id = id;
    this.dir = join(HOME, id);
  }

  static forProject(cwd: string, name: string) {
    // The first worktree is the main checkout, so runs started from any worktree share one folder.
    const main = git(cwd, "worktree", "list", "--porcelain").split("\n")[0]!.slice("worktree ".length);
    return { run: new Run(`${basename(main).replace(/[^\w.-]/g, "-")}/${name}`), project: slash(main) };
  }

  path(...parts: string[]) { return slash(join(this.dir, ...parts)); }

  text(...parts: string[]) {
    const file = this.path(...parts);
    if (!existsSync(file)) throw new Problem(`Missing file: ${file}`);
    return readFileSync(file, "utf8").trim();
  }

  /** Where a job works, when the script makes its worktree. */
  worktree(job: string) { return this.path("worktrees", job); }

  get started() { return existsSync(this.path("state.json")); }

  read(): State {
    if (!this.started) throw new Problem(`Run ${this.id} has not started. Use "start" first.`);
    return JSON.parse(readFileSync(this.path("state.json"), "utf8"));
  }

  private save(name: string, data: unknown) {
    writeFileSync(this.path(`${name}.tmp`), JSON.stringify(data, null, 2));
    renameSync(this.path(`${name}.tmp`), this.path(`${name}.json`));
  }

  /** Plan checks come before there is a state. "start" copies them into it. */
  planChecks(): Job[] {
    const file = this.path("plan-checks.json");
    return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
  }

  updatePlanChecks<T>(change: (jobs: Job[]) => T): T {
    return this.locked(() => {
      if (this.started) throw new Problem(`Run ${this.id} has started, so its plan is fixed.`);
      const jobs = this.planChecks();
      const result = change(jobs);
      this.save("plan-checks", jobs);
      return result;
    });
  }

  /** Creates the state. A plan check that hasn't handed in by now no longer counts. */
  begin(state: Omit<State, "jobs">) {
    this.locked(() => this.save("state", { ...state, jobs: this.planChecks().map((job) => (job.state === "closed" ? job : { ...job, state: "failed" })) }));
  }

  /** After "clean", agents that still work must not change anything. */
  refuseIfGivenUp(state = this.read()) {
    if (state.cleanedAt && !state.done) throw new Problem(`Run ${this.id} was given up and cleaned. End your turn.`);
  }

  update<T>(change: (state: State) => T): T {
    return this.locked(() => {
      const state = this.read();
      this.refuseIfGivenUp(state);
      const result = change(state);
      this.save("state", state);
      return result;
    });
  }

  /** Several agents call the script at once, so every change happens under a lock. Keep `change` fast. */
  private locked<T>(change: () => T): T {
    const lock = this.path("lock");
    for (let tries = 0; ; tries++) {
      try { mkdirSync(lock); break; } catch {
        if (existsSync(lock) && Date.now() - statSync(lock).mtimeMs > 30_000) { rmdirSync(lock); continue; }
        if (tries > 400) throw new Problem(`Another command holds ${lock}`);
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
      }
    }
    try { return change(); } finally { rmdirSync(lock); }
  }

  /** Project-relative paths of the test files in one suite. */
  suite(name: string): string[] {
    const dir = this.path("suites", name);
    if (!existsSync(dir)) return [];
    return readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && !entry.parentPath.includes("__pycache__"))
      .map((entry) => posix.relative(dir, slash(join(entry.parentPath, entry.name))))
      .sort();
  }

  loadPlan(): Plan {
    let raw: Partial<Plan>;
    try { raw = JSON.parse(this.text("plan", "plan.json")); } catch (error) {
      throw error instanceof Problem ? error : new Problem(`plan.json is not valid JSON: ${(error as Error).message}`);
    }
    return { base: "main", github: true, setup: null, title: "", quickVerify: [], verify: [], test: "", ...raw,
      tickets: (raw.tickets ?? []).map((t) => ({ ...t, files: t.files ?? [], blockedBy: t.blockedBy ?? [] })) };
  }
}

export function readModels(): Record<Role, Target[]> {
  const own = join(HOME, "models.json");
  const shipped = JSON.parse(readFileSync(new URL("../models.json", import.meta.url), "utf8"));
  return { ...shipped, ...(existsSync(own) ? JSON.parse(readFileSync(own, "utf8")) : {}) };
}

/** The model on the role's list that this run has used least. `avoid` is the one that just failed. */
export function pickTarget(list: Target[], jobs: Job[], avoid?: Target): Target {
  const name = (target: Target) => `${target.providerInstanceId}/${target.model}`;
  const usable = list.length > 1 && avoid ? list.filter((target) => name(target) !== name(avoid)) : list;
  const used = (target: Target) => jobs.filter((job) => job.role === "code" && name(job.target) === name(target)).length;
  return usable.reduce((best, target) => (used(target) < used(best) ? target : best));
}

export const matches = (file: string, globs: string[]) => globs.some((glob) => file === glob || posix.matchesGlob(file, glob));

/** Everything a ticket waits for, directly or through other tickets. */
function ancestors(tickets: PlanTicket[], key: string, seen = new Set<string>()): Set<string> {
  for (const blocker of tickets.find((t) => t.key === key)?.blockedBy ?? []) {
    if (seen.has(blocker)) continue;
    seen.add(blocker);
    ancestors(tickets, blocker, seen);
  }
  return seen;
}

export function planProblems(plan: Plan, trackedFiles: string[], hasText: (key: string) => boolean): string[] {
  const problems: string[] = [];
  const keys = plan.tickets.map((t) => t.key);
  if (!plan.title) problems.push("The plan has no title.");
  if (plan.quickVerify !== undefined && (!Array.isArray(plan.quickVerify) || plan.quickVerify.some((c) => typeof c !== "string" || !c))) {
    problems.push('"quickVerify" must be a list of commands.');
  }
  if (plan.verify.length === 0) problems.push('"verify" needs at least one command that must pass before the run finishes.');
  if (!plan.test.includes("{files}")) problems.push('"test" must be a command with {files} in it, which runs only the given test files.');
  if (plan.tickets.length === 0) problems.push("The plan has no tickets.");
  if (!hasText("feature")) problems.push("feature.md is missing.");
  for (const t of plan.tickets) {
    if (!/^[a-z0-9-]+$/.test(t.key ?? "") || ["feature", "tests"].includes(t.key)) problems.push(`"${t.key}" can't be a ticket key. Use lowercase letters, digits and hyphens, but not "feature" or "tests".`);
    if (keys.filter((key) => key === t.key).length > 1) problems.push(`Two tickets have the key "${t.key}".`);
    if (!t.title) problems.push(`Ticket ${t.key} has no title.`);
    if (!hasText(t.key)) problems.push(`${t.key}.md is missing.`);
    if (t.files.length === 0) problems.push(`Ticket ${t.key} doesn't say which files it may change.`);
    for (const blocker of t.blockedBy) if (!keys.includes(blocker)) problems.push(`Ticket ${t.key} is blocked by "${blocker}", which doesn't exist.`);
    if (ancestors(plan.tickets, t.key).has(t.key)) problems.push(`Ticket ${t.key} blocks itself through its blockers.`);
  }
  for (const [i, a] of plan.tickets.entries()) for (const b of plan.tickets.slice(i + 1)) {
    if (ancestors(plan.tickets, a.key).has(b.key) || ancestors(plan.tickets, b.key).has(a.key)) continue;
    const shared = new Set([...a.files.filter((f) => matches(f, b.files)), ...b.files.filter((f) => matches(f, a.files)),
      ...trackedFiles.filter((f) => matches(f, a.files) && matches(f, b.files))]);
    if (shared.size > 0) problems.push(`Tickets ${a.key} and ${b.key} can run at the same time, but both may change ${[...shared].slice(0, 5).join(", ")}. Split the files or let one block the other.`);
  }
  return [...new Set(problems)];
}
