/** Decides every step of a factory run. Agents start and do the jobs it hands out. See docs/design.md. */
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { alive, clean, pidOf, sweep, tidy } from "./cleanup.ts";
import { chosenHarness, cliCommand, harness, showCommand, startCli, HARNESSES, usableTargets, type Work } from "./harnesses.ts";
import { endJob, jobTable, readUsage, summary } from "./metrics.ts";
import { git, matches, pickTarget, planProblems, Problem, readModels, Run, sh, tail, tool, type Job, type State, type Ticket, type Usage } from "./run.ts";
import { doctor } from "./setup.ts";

const MAX_FIX_ROUNDS = 2;
const MAX_FAILURES = 2;
const MAX_CODERS = 3;

const SCRIPT = realpathSync(fileURLToPath(import.meta.url)).replaceAll("\\", "/");
const skill = (name: string) => resolve(dirname(SCRIPT), "..", "..", name, "SKILL.md").replaceAll("\\", "/");
const command = (...args: string[]) => `node "${SCRIPT}" ${args.join(" ")}`;
const fence = (text: string) => `\`\`\`\n${text}\n\`\`\``;
const list = (items: string[]) => items.map((item) => `- \`${item}\``).join("\n");
const testCommand = (state: State, files: string[]) => state.plan.test.replace("{files}", files.map((f) => `"${f}"`).join(" "));

function find<T>(item: T | undefined, what: string): T {
  if (item === undefined) throw new Problem(`${what} doesn't exist in this run.`);
  return item;
}
const ticketOf = (state: State, key: string | undefined) => find(state.tickets.find((t) => t.key === key), `Ticket "${key}"`);
const jobOf = ({ jobs }: Pick<State, "jobs">, id: string | undefined) => find(jobs.find((j) => j.id === id), `Job "${id}"`);

/** A job of a started run. Its plan is fixed, so a plan checker can't do anything anymore. */
function agentJob(state: State, id: string | undefined) {
  const job = jobOf(state, id);
  if (job.role === "plan-check") throw new Problem("The run has started, so its plan is fixed. End your turn.");
  return job as Job & { role: Exclude<Job["role"], "plan-check"> };
}

// ---------------------------------------------------------------- planning

function create(name: string) {
  const { run } = Run.forProject(process.cwd(), name);
  if (existsSync(run.dir)) throw new Problem(`Run ${run.id} already exists in ${run.path()}. Choose another name.`);
  mkdirSync(run.path("plan"), { recursive: true });
  writeFileSync(run.path("created"), new Date().toISOString());
  const example = { title: "", base: "main", github: true, setup: null, quickVerify: [], verify: [], test: "",
    tickets: [{ key: "foundation", title: "", files: [], blockedBy: [] }] };
  writeFileSync(run.path("plan", "plan.json"), JSON.stringify(example, null, 2));
  return `Created run ${run.id}. Write the plan in ${run.path("plan")}: plan.json, feature.md and one <key>.md per ticket.`;
}

function check(run: Run, project: string) {
  const plan = run.loadPlan();
  const problems = planProblems(plan, git(project, "ls-files").split("\n"), (key) => existsSync(run.path("plan", `${key}.md`)));
  if (problems.length > 0) throw new Problem(`The plan has ${problems.length} problem(s):\n${problems.map((p) => `- ${p}`).join("\n")}`);
  return plan;
}

const hasRemote = (project: string) => git(project, "remote").split("\n").includes("origin");

/** What the feature branch starts from, as new as the remote has it. */
function baseOf(project: string, base: string) {
  if (!hasRemote(project)) return base;
  git(project, "fetch", "--quiet", "origin");
  return `origin/${base}`;
}

/** Hands out a new plan check. An earlier one that handed in nothing is given up, and another model is used if there is one. */
function planCheck(run: Run) {
  const { project } = Run.forProject(process.cwd(), run.id.split("/")[1]!);
  const sha = git(project, "rev-parse", "--verify", `${baseOf(project, check(run, project).base)}^{commit}`);
  const h = chosenHarness();
  const { job, lost } = run.updatePlanChecks((jobs) => {
    const lost = jobs.find((j) => j.state === "new" || j.state === "started");
    if (lost) endJob(lost, "failed");
    addJob({ jobs, harness: h.name }, "plan-check", undefined, lost?.target);
    return { job: Object.assign(jobs.at(-1)!, { sha }), lost };
  });
  return [
    ...(lost ? [`${lost.id} handed in nothing and no longer counts.`] : []),
    `${h.how[0]!.toUpperCase()}${h.how.slice(1)}:`,
    h.delegate(workOf(run, project, job)),
    `Then end your turn. When the agent ends, run this to see its verdict:\n\n${command("summary", run.id)}`,
    `With "pass" or "issues", read the report: ${run.path("reports", `${job.id}.md`)}\nWith anything else, the agent handed in nothing. Start another one: ${command("plan-check", run.id)}`,
  ].join("\n\n");
}

function planCheckLine(state: State) {
  const last = state.jobs.filter((j) => j.role === "plan-check").pop();
  if (!last) return "Plan check: skipped (optional).";
  return `Plan check: ${last.id}, ${last.verdict ?? "handed in nothing"}.`;
}

function start(run: Run) {
  const { project } = Run.forProject(process.cwd(), run.id.split("/")[1]!);
  if (!run.started) {
    const h = chosenHarness();
    const models = readModels();
    for (const role of ["tests", "code", "review"] as const) usableTargets(h, role, models[role]); // better now than halfway
    const plan = check(run, project);
    if (plan.github && !hasRemote(project)) throw new Problem('The project has no "origin" remote. Set "github" to false in plan.json to run without issues and a pull request.');
    const base = baseOf(project, plan.base);
    const branch = `factory/${run.id.split("/")[1]}`;
    const tree = run.path("feature-branch");
    git(project, "worktree", "add", "--quiet", "--no-track", "-b", branch, tree, base);
    const failed = [...(plan.setup ? [plan.setup] : []), ...plan.verify].map((c) => ({ c, ...sh(c, tree) })).find((r) => !r.ok);
    if (failed) {
      git(project, "worktree", "remove", "--force", tree);
      git(project, "branch", "-D", branch);
      throw new Problem(`"${failed.c}" fails before any change was made:\n${tail(failed.output)}`);
    }
    mkdirSync(run.path("reports"), { recursive: true });
    run.begin({ project, harness: h.name, branch, plan, tests: "waiting", startedAt: new Date().toISOString(),
      ...(existsSync(run.path("created")) && { createdAt: run.text("created") }),
      tickets: plan.tickets.map((t) => ({ ...t, state: "waiting", rounds: 0, failures: 0, suites: [t.key] })) });
  }
  if (run.read().plan.github) publish(run);
  const state = run.read();
  return [
    `Run ${run.id} is ready${state.issue ? `: issue #${state.issue}` : ""}.`,
    planCheckLine(state),
    `Commits will be public under this name: ${git(project, "config", "user.name")} <${git(project, "config", "user.email")}>`,
    harnessOf(state).launch({
      run: run.id, title: `Factory: ${state.plan.title}`, project, target: readModels().dispatch[0]!,
      message: `Read ${skill("factory-dispatch")} and follow it. The run is ${run.id}. Start with:\n\n${command("next", run.id)}`,
      drive: command("run", run.id),
    }),
  ].join("\n\n");
}

/** Creates the issues that don't exist yet, blockers first, so a failed start can be repeated. */
function publish(run: Run) {
  const { project, plan } = run.read();
  const issue = (title: string, body: string) => {
    writeFileSync(run.path("body.md"), body);
    return Number(tool("gh", ["issue", "create", "--title", title, "--body-file", run.path("body.md")], project).split("/").pop());
  };
  const idOf = (number: number) => tool("gh", ["api", `repos/{owner}/{repo}/issues/${number}`, "--jq", ".id"], project);
  const link = (path: string, field: string, number: number) => tool("gh", ["api", "--method", "POST", `repos/{owner}/{repo}/issues/${path}`, "-F", `${field}=${idOf(number)}`], project);
  const parent = run.read().issue ?? issue(plan.title, run.text("plan", "feature.md"));
  run.update((s) => { s.issue = parent; });
  for (let left = plan.tickets; left.length > 0;) {
    const numbers = new Map(run.read().tickets.map((t) => [t.key, t.issue]));
    for (const t of left.filter((t) => t.blockedBy.every((key) => numbers.get(key)))) {
      if (numbers.get(t.key)) continue;
      const blockers = t.blockedBy.map((key) => numbers.get(key)!);
      const number = issue(t.title, `${run.text("plan", `${t.key}.md`)}\n\n## Files\n\nOnly these may change:\n\n${list(t.files)}\n`);
      run.update((s) => { ticketOf(s, t.key).issue = number; });
      link(`${parent}/sub_issues`, "sub_issue_id", number);
      for (const blocker of blockers) link(`${number}/dependencies/blocked_by`, "issue_id", blocker);
    }
    const done = new Set(run.read().tickets.filter((t) => t.issue).map((t) => t.key));
    left = left.filter((t) => !done.has(t.key));
  }
}

// ---------------------------------------------------------------- dispatching

const harnessOf = (state: Pick<State, "harness">) => harness(state.harness ?? "t3-code");

function addJob(state: Pick<State, "jobs" | "harness"> & { tickets?: Ticket[] }, role: Job["role"], ticket?: string, avoid?: Job["target"]) {
  const before = state.jobs.filter((j) => j.role === role && j.ticket === ticket);
  const retries = before.length - 1 - before.findLastIndex((j) => j.state !== "failed");
  state.jobs.push({ id: [ticket, role, before.length + 1].filter(Boolean).join("-"), role, state: "new", retries, fixRounds: state.tickets?.find((t) => t.key === ticket)?.rounds ?? 0,
    target: pickTarget(usableTargets(harnessOf(state), role, readModels()[role]), state.jobs, avoid), ...(ticket && { ticket }) });
}

/** What an agent needs to start on a job. */
function describe(run: Run, j: Job): Work {
  return {
    id: j.id, run: run.id, role: j.role, target: j.target, folder: run.worktree(j.id), exec: command("exec", run.id, j.id),
    prompt: `Read ${skill(`factory-${j.role}`)} and follow it. Your job is ${j.id}. Run this in your working folder first, it prints everything you need:\n\n${command("begin", run.id, j.id)}`,
  };
}

/** The same, with the worktree in place if the harness doesn't make one. */
function workOf(run: Run, project: string, j: Job): Work {
  const work = describe(run, j);
  const h = run.started ? harnessOf(run.read()) : chosenHarness();
  if (h.worktrees === "script" && !existsSync(work.folder)) git(project, "worktree", "add", "--quiet", "--force", "--detach", work.folder);
  return work;
}

function stop(t: Ticket, why: string) {
  t.state = "stopped";
  t.why = why;
}

/** Sends a ticket back to a coder, or stops it when its fix rounds are used up. */
function fix(state: State, t: Ticket, problem: string) {
  t.problem = problem;
  if (t.rounds >= MAX_FIX_ROUNDS) return stop(t, `Still not right after ${MAX_FIX_ROUNDS} fix rounds.\n\n${problem}`);
  t.rounds++;
  t.failures = 0;
  t.state = "coding";
  addJob(state, "code", t.key);
}

function runCommands(commands: string[], cwd: string): string | undefined {
  for (const c of commands) {
    const result = sh(c, cwd);
    if (!result.ok) return `\`${c}\` fails:\n${fence(tail(result.output))}`;
  }
  return undefined;
}

const quickVerify = (state: State, cwd: string) => runCommands(state.plan.quickVerify ?? [], cwd);
const fullVerify = (state: State, cwd: string) => runCommands(state.plan.verify, cwd);

function merge(run: Run, key: string) {
  const state = run.read();
  const t = ticketOf(state, key);
  const tree = run.path("feature-branch");
  const before = git(tree, "rev-parse", "HEAD");
  const first = `Start with \`git merge ${state.branch}\` in your folder, because other tickets were merged since.`;
  let problem: string | undefined;
  try {
    git(tree, "merge", "--quiet", "--no-ff", "-m", `Merge ticket: ${t.title}`, t.sha!);
    const merged = state.tickets.filter((x) => x.state === "merged" || x.key === key);
    const locked = [...new Set(merged.flatMap((x) => x.suites.flatMap((name) => run.suite(name))))].filter((file) => existsSync(join(tree, file)));
    let failure = quickVerify(state, tree);
    if (!failure && locked.length > 0) {
      const tests = sh(testCommand(state, locked), tree);
      if (!tests.ok) failure = `The locked tests fail:\n${fence(tail(tests.output))}`;
    }
    if (failure) problem = `The ticket worked alone, but not together with the feature branch. ${first}\n\n${failure}`;
  } catch (error) {
    problem = `The ticket conflicts with the feature branch. ${first} Solve the conflicts so that both sides keep working.\n\n${(error as Error).message}`;
  }
  if (problem) git(tree, "reset", "--quiet", "--hard", before);
  run.update((s) => {
    const ticket = ticketOf(s, key);
    if (problem) fix(s, ticket, problem);
    else ticket.state = "merged";
  });
}

/** The dispatcher reports that an agent ended. What it handed in decides what happens next. */
function finished(run: Run, id: string | undefined, usage: Usage = {}) {
  const ready = run.update((state): string | undefined => {
    const job = jobOf(state, id);
    Object.assign(job, usage);
    if (job.state === "closed" || job.state === "failed") return;
    const submitted = job.state === "submitted";
    endJob(job, submitted ? "closed" : "failed");
    if (job.role === "tests") {
      if (submitted && !job.stuck) state.tests = "done";
      else if (submitted || state.jobs.filter((j) => j.role === "tests" && j.state === "failed").length >= MAX_FAILURES) {
        state.tests = "stopped";
        state.testsWhy = job.stuck ?? "The test writer ended twice without handing in tests.";
      } else addJob(state, "tests");
      return;
    }
    const t = ticketOf(state, job.ticket);
    if (job.stuck) return stop(t, `${job.id} says it can't be done as written: ${job.stuck}`) as undefined;
    if (!submitted) {
      if (++t.failures >= MAX_FAILURES) stop(t, `Two agents in a row ended without handing in ${job.role === "code" ? "code" : "a review"}.`);
      else addJob(state, job.role, t.key, job.target);
      return;
    }
    t.failures = 0;
    if (job.role === "code") {
      t.state = "reviewing";
      addJob(state, "review", t.key);
      return;
    }
    if (job.verdict === "pass") return t.key;
    t.suites.push(job.id);
    fix(state, t, `The review found bugs. Each has a test that fails now and must pass.\n\n${run.text("reports", `${job.id}.md`)}`);
    return;
  });
  if (ready) merge(run, ready);
  return next(run);
}

function schedule(state: State) {
  if (state.tests === "waiting") {
    state.tests = "writing";
    addJob(state, "tests");
  }
  if (state.tests !== "done") return;
  for (const t of state.tickets) {
    const coders = state.jobs.filter((j) => j.role === "code" && ["new", "started"].includes(j.state)).length;
    if (coders >= MAX_CODERS) return;
    if (t.state !== "waiting" || !t.blockedBy.every((key) => ticketOf(state, key).state === "merged")) continue;
    t.state = "coding";
    addJob(state, "code", t.key);
  }
}

/** All tickets are merged: run the hidden feature tests and full verify suite, then open the pull request. */
function finish(run: Run) {
  const state = run.read();
  const tree = run.path("feature-branch");
  const triggerFeatureFix = (title: string, problem: string) => {
    run.update((s) => {
      const existing = s.tickets.find((t) => t.key === "feature");
      if (existing) fix(s, existing, problem);
      else {
        const suites = [...new Set([...s.tickets.filter((t) => t.state === "merged").flatMap((t) => t.suites), "feature"])];
        s.tickets.push({ key: "feature", title, files: [...new Set(s.plan.tickets.flatMap((t) => t.files))],
          blockedBy: [], state: "coding", rounds: 0, failures: 0, suites, problem });
        addJob(s, "code", "feature");
      }
    });
  };
  if (!state.tickets.some((t) => t.key === "feature")) {
    const files = copySuite(run, "feature", tree);
    const result = sh(testCommand(state, files), tree);
    if (!result.ok) {
      for (const file of files) rmSync(join(tree, file));
      triggerFeatureFix("Make the feature tests pass", `Every ticket is merged, but the tests for the whole feature fail:\n${fence(tail(result.output))}`);
      return;
    }
    git(tree, "add", "--force", "--", ...files);
    if (git(tree, "diff", "--cached", "--name-only")) git(tree, "commit", "--quiet", "-m", "Add tests for the whole feature");
  }
  const failure = fullVerify(state, tree);
  if (failure) {
    triggerFeatureFix("Make the full check pass", `Every ticket is merged and the feature tests pass, but the full check fails:\n${failure}`);
    return;
  }
  let done = `The feature is on the local branch ${state.branch}.`;
  if (state.plan.github) {
    writeFileSync(run.path("body.md"), pullRequestBody(run, state));
    git(tree, "push", "--quiet", "--set-upstream", "origin", state.branch);
    const url = tool("gh", ["pr", "create", "--base", state.plan.base, "--head", state.branch, "--title", state.plan.title, "--body-file", run.path("body.md")], tree);
    done = `The pull request is open: ${url}`;
  }
  run.update((s) => { Object.assign(s, { done, finishedAt: new Date().toISOString() }); });
}

function pullRequestBody(run: Run, state: State) {
  const notes = state.tickets.flatMap((t) => {
    const last = state.jobs.filter((j) => j.role === "review" && j.ticket === t.key && j.verdict === "pass").pop();
    const text = last && run.text("reports", `${last.id}.md`).split(/^## Notes\s*$/m)[1]?.trim();
    return text ? [`**${t.title}**\n\n${text}`] : [];
  });
  const issues = [state.issue, ...state.tickets.map((t) => t.issue)].filter((n) => n !== undefined);
  return [
    run.text("plan", "feature.md"),
    "## Tickets",
    `| Ticket | Issue | Fix rounds |\n|---|---|---|\n${state.tickets.map((t) => `| ${t.title} | ${t.issue ? `#${t.issue}` : "-"} | ${t.rounds} |`).join("\n")}`,
    "## How it was checked",
    `${list(state.plan.verify)}\n- Tests written from the tickets before the code, including tests for the whole feature that the coders didn't see\n- An independent review of every ticket`,
    ...(notes.length > 0 ? ["## Notes from the reviews", ...notes] : []),
    issues.map((n) => `Closes #${n}`).join("\n"),
  ].join("\n\n");
}

function next(run: Run): string {
  run.update(schedule);
  let state = run.read();
  sweep(run, state.project, state.jobs);
  if (!state.done && state.tests === "done" && state.tickets.every((t) => t.state === "merged")) {
    finish(run);
    state = run.read();
  }
  if (state.done) {
    tidy(run, state.project); // a folder that is still in use goes with the next call, or with "clean"
    return `DONE. ${state.done}\n\nTell the user, with this summary. The user merges, not you.\n\n${summary(run)}`;
  }
  const fresh = state.jobs.filter((j) => j.state === "new");
  const running = state.jobs.filter((j) => j.state === "started" || j.state === "submitted");
  const h = harnessOf(state);
  if (fresh.length > 0 && h.name === "cli") return `START ${fresh.length} agent(s): ${fresh.map((j) => j.id).join(", ")}. This command starts them and everything after them:\n\n${command("run", run.id)}`;
  if (fresh.length > 0) {
    return [
      `START ${fresh.length} agent(s). For each one, ${h.how}, then run the command below them with the ${h.handle} you got.`,
      ...fresh.map((j) => `${h.delegate(workOf(run, state.project, j))}\n\n${command("started", run.id, j.id, "<taskId>")}`),
      "Then end your turn. You are woken when an agent ends.",
    ].join("\n\n");
  }
  if (running.length > 0) {
    return `WAIT. End your turn. When one of these agents ends, run its command:\n\n${running.map((j) => `- ${j.id} (task ${j.taskId ?? "unknown"}): ${command("finished", run.id, j.id)}`).join("\n")}`;
  }
  const stopped = [...(state.tests === "stopped" ? [{ key: "tests", why: state.testsWhy }] : []), ...state.tickets.filter((t) => t.state === "stopped")];
  const hasStoppedTicket = state.tickets.some((t) => t.state === "stopped");
  const hasStoppedCode = stopped.some((t) => "sha" in t && Boolean(t.sha));
  return [
    "STOPPED. The user has to decide. Tell them what stopped and why, then wait for their answer.",
    ...stopped.map((t) => `### ${t.key}\n\n${t.why}`),
    `To try again with the user's answer: ${command("retry", run.id, "<key>", '"<answer>"')}`,
    ...(hasStoppedTicket ? [`If a locked test is wrong and the coder should fix it: ${command("retry", run.id, "<key>", "--unlock-tests", '"<answer>"')} (or \`--replace-test <file>=<path>\` to swap in an approved test)`] : []),
    ...(hasStoppedCode ? [`To merge a ticket as it is, when the user says the review is wrong: ${command("accept", run.id, "<key>")}`] : []),
    summary(run),
  ].join("\n\n");
}

function started(run: Run, id: string | undefined, taskId: string | undefined) {
  run.update((state) => {
    const job = jobOf(state, id);
    if (!taskId) throw new Problem("Give the id that you got when you started the agent.");
    job.taskId = taskId;
    if (job.state === "new") job.state = "started";
  });
  const left = run.read().jobs.filter((j) => j.state === "new").map((j) => j.id);
  return left.length > 0 ? `Recorded. Still to start from your list: ${left.join(", ")}` : next(run);
}

function retry(run: Run, args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      "unlock-tests": { type: "boolean", default: false },
      "replace-test": { type: "string", multiple: true, default: [] },
    },
  });
  const [key, ...answerParts] = positionals;
  const answer = answerParts.join(" ").trim();
  if (!key) throw new Problem("Give the key of the stopped ticket.");
  if (!answer) throw new Problem("Give the user's answer.");
  const unlockTests = values["unlock-tests"];
  const replaceTests = values["replace-test"];
  run.update((state) => {
    if (key === "tests" && state.tests === "stopped") {
      if (unlockTests || replaceTests.length > 0) throw new Problem("--unlock-tests and --replace-test apply to a ticket, not to tests.");
      state.tests = "writing";
      state.testsWhy = `The user says: ${answer}`;
      return addJob(state, "tests");
    }
    const t = ticketOf(state, key);
    if (t.state !== "stopped") throw new Problem(`Ticket ${key} is not stopped.`);
    for (const spec of replaceTests) {
      const eq = spec.indexOf("=");
      if (eq <= 0 || eq === spec.length - 1) throw new Problem(`Invalid --replace-test "${spec}". Expected <suite-file>=<local-path>.`);
      const suiteFile = spec.slice(0, eq).replaceAll("\\", "/");
      const localPath = resolve(spec.slice(eq + 1));
      if (!existsSync(localPath)) throw new Problem(`Replacement test file not found: ${localPath}`);
      const suiteName = t.suites.find((name) => run.suite(name).includes(suiteFile));
      if (!suiteName) throw new Problem(`No locked suite for ticket ${t.key} contains "${suiteFile}".`);
      const dest = run.path("suites", suiteName, suiteFile);
      mkdirSync(dirname(dest), { recursive: true });
      copyFileSync(localPath, dest);
    }
    if (unlockTests) {
      const unlockedFiles = [...new Set(t.suites.flatMap((name) => run.suite(name)))];
      t.unlockedSuites = [...new Set([...(t.unlockedSuites ?? []), ...t.suites])];
      t.files = [...new Set([...t.files, ...unlockedFiles])];
      t.suites = [];
    }
    t.decisions = [...(t.decisions ?? []), answer];
    Object.assign(t, { state: "coding", rounds: 0, failures: 0, problem: `${t.why}\n\nThe user decided: ${answer}` });
    addJob(state, "code", t.key);
  });
  return next(run);
}

function accept(run: Run, key: string | undefined) {
  const t = ticketOf(run.read(), key);
  if (t.state !== "stopped" || !t.sha) throw new Problem(`Ticket ${key} is not a stopped ticket with submitted code.`);
  merge(run, t.key);
  return next(run);
}

// ---------------------------------------------------------------- command line agents

const cliOf = (run: Run, project: string, job: Job) =>
  cliCommand(describe(run, job), realpathSync.native(run.dir), realpathSync.native(resolve(project, git(project, "rev-parse", "--git-common-dir"))));

/** Runs one job as a process, and returns when it has ended. */
async function work(run: Run, project: string, job: Job) {
  const cli = cliOf(run, project, job);
  workOf(run, project, job);
  const { pid, ended } = startCli(cli, run.path("logs", `${job.id}.log`));
  if (run.started) run.update((s) => {
    const j = jobOf(s, job.id);
    j.taskId = `cli-${pid}`;
    if (j.state === "new") j.state = "started";
  });
  await ended;
  const record = (jobs: Job[]) => { Object.assign(jobOf({ jobs }, job.id), readUsage(run.path("logs", `${job.id}.log`))); };
  if (run.started) run.update((s) => record(s.jobs));
  else run.updatePlanChecks(record);
}

/** Runs one job. The next step is left to whoever asked for it. */
async function exec(run: Run, id: string | undefined): Promise<string> {
  const { project } = run.started ? run.read() : Run.forProject(process.cwd(), run.id.split("/")[1]!);
  const jobs = () => (run.started ? run.read().jobs : run.planChecks());
  const h = run.started ? harnessOf(run.read()) : chosenHarness();
  if (h.worktrees !== "script") throw new Problem(`The ${h.name} harness starts its agents itself.`);
  const job = jobOf({ jobs: jobs() }, id);
  if (job.state !== "new") throw new Problem(`Job ${job.id} is already ${job.state}.`);
  await work(run, project, job);
  if (run.started) return finished(run, id);
  sweep(run, project, jobs());
  return `${jobTable(run.planChecks())}\n\nThe agent's output: ${run.path("logs", `${job.id}.log`)}`;
}

/** Does the dispatcher's work without an agent, until the run is done or the user has to decide. */
async function drive(run: Run, dry: boolean): Promise<string> {
  const state = run.read();
  if (harnessOf(state).name !== "cli") throw new Problem(`Run ${run.id} was started with the ${harnessOf(state).name} harness. "run" needs a run that was started with "cli".`);
  if (dry) {
    schedule(state); // on this copy only
    const fresh = state.jobs.filter((j) => j.state === "new");
    return fresh.length > 0 ? fresh.map((j) => `# ${j.id}\n${showCommand(cliOf(run, state.project, j))}`).join("\n\n") : "No agent would be started now.";
  }
  // Jobs that an earlier "run" left behind when it was interrupted.
  for (const j of state.jobs.filter((j) => j.role !== "plan-check" && (j.state === "started" || j.state === "submitted"))) {
    const pid = pidOf(j);
    if (pid && alive(pid)) throw new Problem(`${j.id} still runs as process ${pid}. Wait until it ends. If that process is something else, run: ${command("finished", run.id, j.id)}`);
    finished(run, j.id);
  }
  const active = new Map<string, Promise<string>>();
  try {
    for (;;) {
      const text = next(run);
      for (const job of run.read().jobs.filter((j) => j.state === "new")) {
        console.error(`${job.id} starts: ${job.target.model}`);
        active.set(job.id, work(run, state.project, job).then(() => job.id));
      }
      if (active.size === 0) return text;
      const id = await Promise.race(active.values());
      active.delete(id);
      const job = jobOf(run.read(), id);
      console.error(`${id} ended: ${job.state === "submitted" ? job.verdict ?? (job.stuck ? "stuck" : "handed in") : `handed in nothing, see ${run.path("logs", `${id}.log`)}`}`);
      finished(run, id);
    }
  } finally {
    await Promise.allSettled(active.values()); // after a problem, let the others hand in. The next "run" continues with them
  }
}

// ---------------------------------------------------------------- agents

const same = (a: string, b: string) => realpathSync.native(a).toLowerCase() === realpathSync.native(b).toLowerCase();

/** Agents work in their own worktree. This refuses the user's checkout, where switching commits would disturb their work. */
function agentFolder(run: Run, state: Pick<State, "project">): string {
  const cwd = git(process.cwd(), "rev-parse", "--show-toplevel");
  const tree = run.path("feature-branch");
  if (same(cwd, state.project) || (existsSync(tree) && same(cwd, tree))) throw new Problem(`Run this in your own worktree, not in ${cwd}.`);
  const shared = (dir: string) => resolve(dir, git(dir, "rev-parse", "--git-common-dir"));
  if (!same(shared(cwd), shared(state.project))) throw new Problem(`${cwd} is not a worktree of ${state.project}.`);
  return cwd;
}

function copySuite(run: Run, name: string, cwd: string): string[] {
  const files = run.suite(name);
  for (const file of files) {
    mkdirSync(dirname(join(cwd, file)), { recursive: true });
    copyFileSync(run.path("suites", name, file), join(cwd, file));
  }
  return files;
}

function ticketText(run: Run, state: State, t: Ticket): string {
  if (t.key === "feature") {
    const originals = state.tickets.filter((x) => x.key !== "feature");
    const sections = originals.map((x) => {
      const body = ticketText(run, state, x);
      const decisions = x.decisions?.length ? `\n\n### User decisions\n\n${x.decisions.map((d) => `- ${d}`).join("\n")}` : "";
      return `## Ticket ${x.key}: ${x.title}\n\n${body}${decisions}`;
    });
    return [t.title, ...sections].join("\n\n");
  }
  if (!t.issue) return run.text("plan", `${t.key}.md`);
  return tool("gh", ["issue", "view", String(t.issue), "--json", "body", "--jq", ".body"], state.project);
}

/** A plan check that is still open, and the folder of its agent. */
function openPlanCheck(run: Run, id: string | undefined) {
  const job = jobOf({ jobs: run.planChecks() }, id);
  if (job.state !== "new" && job.state !== "started") throw new Problem(`Job ${job.id} is already ${job.state}.`);
  const { run: here, project } = Run.forProject(process.cwd(), run.id.split("/")[1]!);
  if (here.id !== run.id) throw new Problem(`${process.cwd()} doesn't belong to the project of ${run.id}.`);
  return { job, cwd: agentFolder(run, { project }) };
}

function beginPlanCheck(run: Run, id: string | undefined): string {
  const { job, cwd } = openPlanCheck(run, id);
  const plan = run.loadPlan();
  mkdirSync(run.path("reports"), { recursive: true });
  if (!job.startedAt) {
    if (git(cwd, "status", "--porcelain", "--untracked-files=no")) throw new Problem("Your worktree has uncommitted changes. Nobody should have worked here yet.");
    git(cwd, "switch", "--quiet", "--detach", job.sha!);
    run.updatePlanChecks((jobs) => { Object.assign(jobOf({ jobs }, id), { state: "started", startedAt: new Date().toISOString() }); });
  }
  return [
    `# The plan\n\nIts files are in ${run.path("plan")}. This is all of them. Don't change them.`,
    `# plan.json\n\n${fence(run.text("plan", "plan.json"))}`,
    `# feature.md\n\n${run.text("plan", "feature.md")}`,
    ...plan.tickets.map((t) => `# ${t.key}.md: ${t.title}\n\n${run.text("plan", `${t.key}.md`)}`),
    `# The project\n\nYour folder has the project as it is before the feature. ${plan.setup ? `It isn't set up. If you need to run something, run \`${plan.setup}\` first.` : "It needs no setup."}`,
    `# Where your report goes\n\n\`${run.path("reports", `${job.id}.md`)}\``,
    `# Hand in\n\nWhen you are done: \`${command("submit", run.id, job.id)}\`\n\nIt checks your report and says what is missing. You are done only when it prints ACCEPTED.`,
  ].join("\n\n");
}

function submitPlanCheck(run: Run, id: string | undefined): string {
  const { job, cwd } = openPlanCheck(run, id);
  if (!job.startedAt) throw new Problem(`Run "begin" for ${job.id} first.`);
  if (git(cwd, "rev-parse", "HEAD") !== job.sha || git(cwd, "status", "--porcelain")) throw new Problem("You changed the project. Put it back and remove what you added: a plan check only reports.");
  const report = run.text("reports", `${job.id}.md`).replaceAll("\r\n", "\n");
  const verdict = /^Verdict: (pass|issues)[ \t]*(?:\n|$)/.exec(report)?.[1] as "pass" | "issues" | undefined;
  if (!verdict) throw new Problem('The first line of the report must be "Verdict: pass" or "Verdict: issues".');
  const section = report.split(/^## Findings[ \t]*$/m)[1]?.split(/^## /m)[0] ?? "";
  const findings = section.split(/^(?=\d+\. )/m).filter((text) => /^\d+\. /.test(text));
  if (verdict === "pass" && findings.length > 0) throw new Problem("The verdict is pass, but there are findings. Change the verdict, or move them to the notes.");
  if (verdict === "issues" && findings.length === 0) throw new Problem('The verdict is issues, but there is no numbered finding under "## Findings".');
  const vague = findings.filter((text) => !/^\s+Rule: *\S/m.test(text)).map((text) => text.split(".")[0]);
  if (vague.length > 0) throw new Problem(`These findings have no "Rule:" line that names the ticket and rule: ${vague.join(", ")}`);
  run.updatePlanChecks((jobs) => { endJob(Object.assign(jobOf({ jobs }, id), { verdict, submittedAt: new Date().toISOString() }), "closed"); });
  return "ACCEPTED. End with the verdict and the number of findings. The planner reads your report.";
}

function begin(run: Run, id: string | undefined): string {
  if (!run.started) return beginPlanCheck(run, id);
  const state = run.read();
  const job = agentJob(state, id);
  if (job.state !== "new" && job.state !== "started") throw new Problem(`Job ${job.id} is already ${job.state}.`);
  const cwd = agentFolder(run, state);
  const t = job.ticket ? ticketOf(state, job.ticket) : undefined;
  const locked = t && job.role === "code" ? t.suites : [];
  if (job.role === "review") mkdirSync(run.path("reports"), { recursive: true });
  if (!job.startedAt) {
    if (git(cwd, "status", "--porcelain", "--untracked-files=no")) throw new Problem("Your worktree has uncommitted changes. Nobody should have worked here yet.");
    git(cwd, "switch", "--quiet", "--detach", t?.sha ?? state.branch);
    const files = locked.flatMap((name) => copySuite(run, name, cwd));
    const unlockedFiles = (t && job.role === "code" ? (t.unlockedSuites ?? []) : []).flatMap((name) =>
      run.suite(name).filter((file) => !existsSync(join(cwd, file))).map((file) => {
        mkdirSync(dirname(join(cwd, file)), { recursive: true });
        copyFileSync(run.path("suites", name, file), join(cwd, file));
        return file;
      }),
    );
    const added = [...new Set([...files, ...unlockedFiles])];
    if (added.length > 0) {
      git(cwd, "add", "--force", "--", ...added);
      if (git(cwd, "diff", "--cached", "--name-only")) git(cwd, "commit", "--quiet", "-m", `Add tests for: ${t!.title}`);
    }
    if (state.plan.setup) {
      const setup = sh(state.plan.setup, cwd);
      if (!setup.ok) throw new Problem(`"${state.plan.setup}" fails:\n${tail(setup.output)}`);
    }
    const sha = git(cwd, "rev-parse", "HEAD");
    run.update((s) => { Object.assign(jobOf(s, id), { sha, startedAt: new Date().toISOString() }); });
  }
  const feature = `# Feature\n\n${run.text("plan", "feature.md")}`;
  const quick = state.plan.quickVerify ?? [];
  const commands = [
    "# Commands",
    ...(quick.length > 0 ? [`Quick checks (run on every submit and merge):\n\n${list(quick)}`] : []),
    `Full check (runs before the run starts and once at the end):\n\n${list(state.plan.verify)}`,
    `To run only some test files: \`${state.plan.test}\``,
  ].join("\n\n");
  const handIn = `# Hand in\n\nWhen you are done: \`${command("submit", run.id, job.id)}\`\n\nIt checks your work and says what is missing. You are done only when it prints ACCEPTED.\n\nIf the job can't be done as written: \`${command("stuck", run.id, job.id, '"<why, in one or two sentences>"')}\``;

  if (job.role === "tests") {
    return [feature, ...state.tickets.map((x) => `# Ticket ${x.key}: ${x.title}\n\n${ticketText(run, state, x)}\n\nMay change: ${x.files.join(", ")}`),
      `# Where the tests go\n\nWrite each file under its folder, with the path it will have in the project. Use new file names only.\n\n${list([...state.tickets.map((x) => `${run.path("suites", x.key)}/`), `${run.path("suites", "feature")}/`])}\n\nThe last folder is for tests of the whole feature. Coders don't see it.`,
      ...(state.testsWhy ? [`# From the last attempt\n\n${state.testsWhy}`] : []), commands, handIn].join("\n\n");
  }
  const decisions = t!.decisions?.length ? [`# User decisions\n\n${t!.decisions.map((d) => `- ${d}`).join("\n")}`] : [];
  const ticket = `# Your ticket: ${t!.title}\n\n${ticketText(run, state, t!)}`;
  if (job.role === "code") {
    const lockedFiles = locked.flatMap((name) => run.suite(name));
    const lockNote = lockedFiles.length > 0
      ? `These tests are locked. Make them pass without editing them:\n\n${list(lockedFiles)}`
      : "No tests are locked for this ticket; unlocked tests may be edited to match the ticket and user decisions.";
    return [feature, ticket, ...decisions, ...(t!.problem ? [`# Solve this now\n\n${t!.problem}`] : []),
      `# Files\n\nYou may change:\n\n${list(t!.files)}\n\n${lockNote}`,
      commands, handIn].join("\n\n");
  }
  const base = git(cwd, "merge-base", state.branch, t!.sha!);
  return [feature, ticket, ...decisions, `# What to review\n\n\`git diff ${base.slice(0, 10)} HEAD\``,
    ...(t!.problem ? [`# What this version had to fix\n\n${t!.problem}`] : []),
    `# Where your review goes\n\n- Report: \`${run.path("reports", `${job.id}.md`)}\`\n- Proofs, under the path they will have in the project: \`${run.path("suites", job.id)}/\``,
    commands, handIn].join("\n\n");
}

function submit(run: Run, id: string | undefined): string {
  if (!run.started) return submitPlanCheck(run, id);
  const state = run.read();
  const job = agentJob(state, id);
  if (!job.startedAt) throw new Problem(`Run "begin" for ${job.id} first.`);
  if (job.state !== "new" && job.state !== "started") throw new Problem(`Job ${job.id} is already ${job.state}.`);
  const cwd = agentFolder(run, state);
  const accepted = { tests: submitTests, code: submitCode, review: submitReview }[job.role](run, state, job, cwd);
  run.update((s) => {
    Object.assign(jobOf(s, id), { ...accepted, state: "submitted", submittedAt: new Date().toISOString() });
    if (job.role === "code") ticketOf(s, job.ticket).sha = accepted.sha!;
  });
  return "ACCEPTED. End with a short report: what you did, what you are unsure about, and what you decided that the ticket didn't say.";
}

/** Runs test files in a clean checkout and leaves it clean. */
function trySuite(run: Run, state: State, name: string, cwd: string, only?: string) {
  const files = run.suite(name);
  const taken = files.filter((file) => existsSync(join(cwd, file)));
  if (taken.length > 0) throw new Problem(`These files already exist in the project. Use new names:\n${list(taken)}`);
  copySuite(run, name, cwd);
  try { return sh(testCommand(state, only ? [only] : files), cwd); } finally { for (const file of files) rmSync(join(cwd, file)); }
}

function submitTests(run: Run, state: State, _job: Job, cwd: string): Partial<Job> {
  const names = [...state.tickets.map((t) => t.key), "feature"];
  const empty = names.filter((name) => run.suite(name).length === 0);
  if (empty.length > 0) throw new Problem(`No tests yet for: ${empty.join(", ")}`);
  const files = names.flatMap((name) => run.suite(name));
  const twice = files.filter((file, i) => files.indexOf(file) !== i);
  if (twice.length > 0) throw new Problem(`Two folders contain the same file:\n${list(twice)}`);
  for (const name of names) {
    if (trySuite(run, state, name, cwd).ok) throw new Problem(`The tests in "${name}" pass before the feature exists, so they check nothing new.`);
  }
  return {};
}

function submitCode(run: Run, state: State, job: Job, cwd: string): Partial<Job> {
  const t = ticketOf(state, job.ticket);
  const forgotten = git(cwd, "ls-files", "--others", "--exclude-standard").split("\n").filter((file) => matches(file, t.files));
  const open = git(cwd, "diff", "HEAD", "--name-only").split("\n").filter(Boolean);
  if (forgotten.length + open.length > 0) throw new Problem(`Commit these files first:\n${list([...open, ...forgotten])}`);
  const sha = git(cwd, "rev-parse", "HEAD");
  if (sha === job.sha) throw new Problem("There is no new commit.");
  if (git(cwd, "merge-base", job.sha!, sha) !== job.sha) throw new Problem("Your commits don't build on the commit you started from. Don't rewrite or drop earlier commits.");

  const locked = t.suites.flatMap((name) => run.suite(name).map((file) => ({ file, original: run.path("suites", name, file) })));
  const text = (path: string) => (existsSync(path) ? readFileSync(path, "utf8").replaceAll("\r\n", "\n") : undefined);
  const edited = locked.filter(({ file, original }) => text(join(cwd, file)) !== text(original)).map(({ file }) => file);
  if (edited.length > 0) throw new Problem(`These tests are locked. Put them back as they were:\n${list(edited)}`);
  const names = new Set(locked.map(({ file }) => file));
  const outside = git(cwd, "diff", "--name-only", "--no-renames", git(cwd, "merge-base", state.branch, sha), sha).split("\n")
    .filter((file) => file && !names.has(file) && !matches(file, t.files));
  if (outside.length > 0) throw new Problem(`This ticket may not change these files. Undo it in a new commit:\n${list(outside)}`);

  const failure = quickVerify(state, cwd);
  if (failure) throw new Problem(failure);
  const unlockedExisting = (t.unlockedSuites ?? []).flatMap((name) => run.suite(name)).filter((file) => existsSync(join(cwd, file)));
  const testFiles = [...new Set([...names, ...unlockedExisting])];
  if (testFiles.length > 0) {
    const tests = sh(testCommand(state, testFiles), cwd);
    if (!tests.ok) throw new Problem(`${names.size > 0 ? "The locked tests fail" : "The ticket tests fail"}:\n${tail(tests.output)}`);
  }
  git(cwd, "update-ref", `refs/factory/${run.id.split("/")[1]}/${t.key}`, sha); // keeps the commit when the worktree is deleted
  return { sha };
}

function submitReview(run: Run, state: State, job: Job, cwd: string): Partial<Job> {
  const t = ticketOf(state, job.ticket);
  if (git(cwd, "rev-parse", "HEAD") !== t.sha || git(cwd, "diff", "HEAD", "--name-only")) throw new Problem("You changed the code. Put it back: a review only reports.");
  const verdict = /^Verdict: (pass|bugs)\s*$/m.exec(run.text("reports", `${job.id}.md`).split("\n")[0]!)?.[1] as Job["verdict"];
  if (!verdict) throw new Problem('The first line of the report must be "Verdict: pass" or "Verdict: bugs".');
  const proofs = run.suite(job.id);
  if (verdict === "pass" && proofs.length > 0) throw new Problem("The verdict is pass, but there are proofs. Change the verdict or delete them.");
  if (verdict === "bugs" && proofs.length === 0) throw new Problem("A bug counts only with a proof: a test that fails because of it. Without one, move it to the notes.");
  for (const proof of proofs) {
    if (trySuite(run, state, job.id, cwd, proof).ok) throw new Problem(`${proof} passes, so it proves nothing. Fix it, or delete it and move the point to the notes.`);
  }
  return { verdict };
}

function stuck(run: Run, id: string | undefined, why: string) {
  if (!why) throw new Problem("Say why.");
  let committedSha: string | undefined;
  const state = run.read();
  const job = agentJob(state, id);
  if (job.role === "code" && job.sha && job.ticket) {
    try {
      const cwd = agentFolder(run, state);
      const dirtyTracked = git(cwd, "diff", "HEAD", "--name-only");
      const sha = git(cwd, "rev-parse", "HEAD");
      if (!dirtyTracked && sha !== job.sha && git(cwd, "merge-base", job.sha, sha) === job.sha) {
        git(cwd, "update-ref", `refs/factory/${run.id.split("/")[1]}/${job.ticket}`, sha);
        committedSha = sha;
      }
    } catch {
      // Allow stuck to succeed even when not in a worktree or without a new commit.
    }
  }
  run.update((s) => {
    const j = agentJob(s, id);
    Object.assign(j, { state: "submitted", stuck: why, submittedAt: new Date().toISOString(), ...(committedSha && { sha: committedSha }) });
    if (committedSha && j.ticket) ticketOf(s, j.ticket).sha = committedSha;
  });
  return "Noted. The user will decide. End your turn with a short report.";
}

// ---------------------------------------------------------------- command line

const HELP = `Usage: node factory.ts <command>

Planner:    new <name> | check <run> | plan-check <run> | start <run>
Dispatcher: next <run> | started <run> <job> <taskId> | finished <run> <job> [--tokens <n>] [--cost-usd <n>] | retry <run> <key> [--unlock-tests] [--replace-test <file>=<path>] "<answer>" | accept <run> <key>
Agents:     begin <run> <job> | submit <run> <job> | stuck <run> <job> "<why>"
No agent:   run <run> [--dry-run] | exec <run> <job>   (starts agents as processes, for the cli harness)
Anyone:     status <run> (or summary)   (progress, time and cost as markdown tables)
            clean <run> [--purge]       (gives up a run that isn't done, and removes its worktrees and refs. --purge or --all: its folder too)
            doctor                      (checks the installation)

FACTORY_HARNESS or "harness" in ~/.factory/config.json chooses what starts the agents of new runs:
${Object.keys(HARNESSES).join(", ")}`;

/** Tokens and cost that the dispatcher got from its harness. */
function usageFrom(args: string[]): Usage {
  const { values } = parseArgs({ args, options: { tokens: { type: "string" }, "cost-usd": { type: "string" } } });
  const number = (name: "tokens" | "cost-usd") => {
    const text = values[name];
    if (text !== undefined && !/^\d+(\.\d+)?$/.test(text)) throw new Problem(`--${name} must be a number.`);
    return text === undefined ? undefined : Number(text);
  };
  const [tokens, costUsd] = [number("tokens"), number("cost-usd")];
  return { ...(tokens !== undefined && { tokens }), ...(costUsd !== undefined && { costUsd }) };
}

function main([name, id, ...rest]: string[]): string | Promise<string> {
  if (name === "doctor" && !id) {
    const { ok, text } = doctor();
    if (!ok) process.exitCode = 1;
    return text;
  }
  if (!name || !id) return HELP;
  if (name === "new") return create(id);
  const run = new Run(id);
  if (run.started && !["status", "summary", "clean"].includes(name)) run.refuseIfGivenUp();
  switch (name) {
    case "check": check(run, Run.forProject(process.cwd(), id.split("/")[1]!).project); return "The plan is complete.";
    case "plan-check": return planCheck(run);
    case "start": return start(run);
    case "next": return next(run);
    case "started": return started(run, rest[0], rest[1]);
    case "finished": return finished(run, rest[0], usageFrom(rest.slice(1)));
    case "retry": return retry(run, rest);
    case "accept": return accept(run, rest[0]);
    case "run":
      if (rest.some((option) => option !== "--dry-run")) return HELP;
      return drive(run, rest.length > 0);
    case "exec": return exec(run, rest[0]);
    case "begin": return begin(run, rest[0]);
    case "submit": return submit(run, rest[0]);
    case "stuck": return stuck(run, rest[0], rest.slice(1).join(" "));
    case "summary":
    case "status": return summary(run);
    case "clean":
      if (rest.some((option) => option !== "--purge" && option !== "--all")) return HELP;
      return clean(run, rest.length > 0);
    default: return HELP;
  }
}

try { console.log(await main(process.argv.slice(2))); } catch (error) {
  if (!(error instanceof Problem || (error as NodeJS.ErrnoException).code?.startsWith("ERR_PARSE_ARGS"))) throw error;
  console.error(`PROBLEM: ${(error as Error).message}`);
  process.exitCode = 1;
}
