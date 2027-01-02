/** What a run cost: time, attempts and, where an agent's program reports them, tokens and money. */
import { existsSync, readFileSync } from "node:fs";
import type { Job, Role, Run, State, Usage } from "./run.ts";

const isOpen = (j: Job) => j.state === "new" || j.state === "started" || j.state === "submitted";
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

/** Ends a job. An agent that handed in worked until then, and any other until someone noticed that it ended. */
export function endJob(job: Job, state: "closed" | "failed") {
  job.state = state;
  job.finishedAt = new Date().toISOString();
  if (job.startedAt) job.durationMs = Date.parse(job.submittedAt ?? job.finishedAt) - Date.parse(job.startedAt);
}

function durationOf(j: Job, now: number): number | undefined {
  if (j.durationMs !== undefined || !j.startedAt) return j.durationMs;
  if (j.submittedAt) return Date.parse(j.submittedAt) - Date.parse(j.startedAt); // also for runs from before durationMs
  return isOpen(j) ? now - Date.parse(j.startedAt) : undefined;
}

/** What a program reported at the end of its output: the JSON result of `claude -p --output-format json`, or {"tokens": 1, "costUsd": 1}. */
export function readUsage(log: string): Usage {
  if (!existsSync(log)) return {};
  for (const line of readFileSync(log, "utf8").split("\n").reverse()) {
    if (!line.startsWith("{")) continue;
    let data: Record<string, unknown>;
    try { data = JSON.parse(line); } catch { continue; }
    const counts = Object.entries(data.usage ?? {}).filter(([name, value]) => name.endsWith("_tokens") && isCount(value)).map(([, value]) => value as number);
    const tokens = data.tokens ?? (counts.length > 0 ? counts.reduce((a, b) => a + b) : undefined);
    const costUsd = data.costUsd ?? data.total_cost_usd;
    if (isCount(tokens) || isCount(costUsd)) return { ...(isCount(tokens) && { tokens }), ...(isCount(costUsd) && { costUsd }) };
  }
  return {};
}

// ---------------------------------------------------------------- tables

const minutes = (ms: number | undefined) => (ms === undefined ? "-" : `${(ms / 60_000).toFixed(1)} min`);
const table = (head: string[], rows: (string | number)[][]) =>
  [head, head.map(() => "---")].map((cells) => `|${cells.map((c) => (c === "---" ? c : ` ${c} `)).join("|")}|`).concat(rows.map((cells) => `| ${cells.join(" | ")} |`)).join("\n");

/** Undefined when no job reported it. A sum over only some of the jobs is marked, because it is too low. */
function total(jobs: Job[], field: keyof Usage, show: (value: number) => string) {
  const known = jobs.map((j) => j[field]).filter((value) => value !== undefined);
  if (known.length === 0) return "-";
  return `${known.length < jobs.length ? "at least " : ""}${show(known.reduce((a, b) => a + b))}`;
}
const usageHead = (jobs: Job[]) => (jobs.some((j) => j.tokens !== undefined || j.costUsd !== undefined) ? ["Tokens", "Cost"] : []);
const usageCells = (jobs: Job[], all: Job[]) =>
  (usageHead(all).length > 0 ? [total(jobs, "tokens", String), total(jobs, "costUsd", (value) => `$${value.toFixed(value < 0.1 ? 3 : 2)}`)] : []);

export function jobTable(jobs: Job[], now = Date.now()) {
  const result = (j: Job) => (j.stuck ? "stuck" : j.verdict ?? (j.state === "closed" ? "done" : j.state));
  return table(["Job", "Model", "Result", "Time", "Retries", "Fix round", ...usageHead(jobs)],
    jobs.map((j) => [j.id, j.target.model, result(j), minutes(durationOf(j, now)), j.retries ?? "-", j.fixRounds ?? "-", ...usageCells([j], jobs)]));
}

function roleTable(jobs: Job[], now: number) {
  const row = (name: string, some: Job[]) => {
    const times = some.map((j) => durationOf(j, now)).filter((ms) => ms !== undefined);
    return [name, some.length, some.filter((j) => j.state === "failed").length, minutes(times.length > 0 ? times.reduce((a, b) => a + b) : undefined), ...usageCells(some, jobs)];
  };
  const roles = (["plan-check", "tests", "code", "review"] satisfies Role[]).filter((role) => jobs.some((j) => j.role === role));
  return table(["Role", "Jobs", "Failures", "Agent time", ...usageHead(jobs)], [...roles.map((role) => row(role, jobs.filter((j) => j.role === role))), row("All", jobs)]);
}

function headline(id: string, state: State, now: number) {
  const open = state.jobs.filter(isOpen);
  const stopped = state.tests === "stopped" || state.tickets.some((t) => t.state === "stopped");
  const word = state.done ? "done" : state.cleanedAt ? "given up" : open.length > 0 ? "running" : stopped ? "stopped" : "between two steps";
  const end = state.finishedAt ?? (state.done ? undefined : state.cleanedAt);
  const wall = state.startedAt && (end || !state.done) ? (end ? Date.parse(end) : now) - Date.parse(state.startedAt) : undefined;
  return [
    `Run ${id}: ${word}. Time since the start: ${minutes(wall)}${end || state.done ? "" : " so far"}.`,
    `${state.tickets.filter((t) => t.state === "merged").length} of ${state.tickets.length} tickets merged.`,
    ...(!state.done && open.length > 0 ? [`Open jobs: ${open.map((j) => j.id).join(", ")}.`] : []),
  ].join(" ");
}

/** The state of a run as markdown that fits into docs/experiments. For a run that isn't finished, times go up to now. */
export function summary(run: Run): string {
  const now = Date.now();
  if (!run.started && run.planChecks().length > 0) return jobTable(run.planChecks(), now);
  const state = run.read();
  return [
    headline(run.id, state, now),
    roleTable(state.jobs, now),
    jobTable(state.jobs, now),
    table(["Ticket", "State", "Fix rounds"], state.tickets.map((t) => [t.key, t.state, t.rounds])),
  ].join("\n\n");
}
