/** Removes what a run leaves in the project: worktrees and refs. Plan, state and reports stay. */
import { existsSync, readdirSync, rmSync } from "node:fs";
import { endJob } from "./metrics.ts";
import { git, Problem, Run, type Job } from "./run.ts";

/** Returns false if a program still uses the folder. */
function removeTree(project: string, tree: string): boolean {
  try { git(project, "worktree", "remove", "--force", tree); return true; } catch { /* not a worktree anymore, or in use */ }
  try {
    rmSync(tree, { recursive: true, force: true, maxRetries: 3 });
    git(project, "worktree", "prune");
    return true;
  } catch { return false; }
}

const jobTrees = (run: Run) => (existsSync(run.path("worktrees")) ? readdirSync(run.path("worktrees")) : []);

/** Removes the worktrees that the script made for jobs that are over. Submitted commits are kept by a ref. */
export function sweep(run: Run, project: string, jobs: Job[]) {
  for (const id of jobTrees(run)) {
    if (jobs.some((j) => j.id === id && (j.state === "closed" || j.state === "failed"))) removeTree(project, run.worktree(id)); // the next sweep gets what is still in use
  }
}

/** For a run that is over: removes its refs and every worktree that the script made. Returns what it removed and what is still in use. */
export function tidy(run: Run, project: string) {
  const trees = [...jobTrees(run).map((id) => run.worktree(id)), run.path("feature-branch")].filter((tree) => existsSync(tree));
  const busy = trees.filter((tree) => !removeTree(project, tree));
  const refs = git(project, "for-each-ref", "--format=%(refname)", `refs/factory/${run.id.split("/")[1]}`).split("\n").filter(Boolean);
  for (const ref of refs) git(project, "update-ref", "-d", ref);
  return { trees: trees.length - busy.length, refs: refs.length, busy };
}

export function alive(pid: number) {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === "EPERM"; }
}

export const pidOf = (job: Job) => Number(/^cli-(\d+)$/.exec(job.taskId ?? "")?.[1]) || undefined;

/** Gives up a run that isn't done, and removes what it left in the project. `purge` also removes its folder. */
export function clean(run: Run, purge: boolean): string {
  if (!existsSync(run.path("plan"))) throw new Problem(`There is no run ${run.id} in ${run.path()}.`);
  const notes: string[] = [];
  let project: string;
  if (run.started) {
    const state = run.read();
    project = state.project;
    if (!existsSync(project)) throw new Problem(`The project ${project} doesn't exist anymore, so there is nothing to clean in it. Delete ${run.path()} yourself if you don't need it.`);
    const open = state.jobs.filter((j) => j.state === "started" || j.state === "submitted");
    const live = open.find((j) => pidOf(j) && alive(pidOf(j)!));
    if (live) throw new Problem(`${live.id} still runs as process ${pidOf(live)}. Stop "run" and that process first.`);
    if (!state.cleanedAt) run.update((s) => {
      for (const j of s.jobs) if (["new", "started", "submitted"].includes(j.state)) endJob(j, "failed");
      s.cleanedAt = new Date().toISOString();
    });
    if (!state.done) {
      if (open.length > 0) notes.push(`These agents may still be working. Stop them in your harness: ${open.map((j) => `${j.id} (${j.taskId ?? "unknown"})`).join(", ")}`);
      const unmerged = state.tickets.filter((t) => t.sha && t.state !== "merged");
      if (unmerged.length > 0) notes.push(`These tickets were handed in but not merged. Git deletes their commits after a while. To keep one: git branch <name> <commit>\n${unmerged.map((t) => `- ${t.key}: ${t.sha}`).join("\n")}`);
    }
    if (git(project, "branch", "--list", state.branch)) notes.push(`The branch ${state.branch} is still there. If you don't need it: git branch -D ${state.branch}`);
  } else {
    const here = Run.forProject(process.cwd(), run.id.split("/")[1]!);
    if (here.run.id !== run.id) throw new Problem(`Run this in the project of ${run.id}.`);
    project = here.project;
    if (run.planChecks().some((j) => j.state !== "closed" && j.state !== "failed")) run.updatePlanChecks((jobs) => {
      for (const j of jobs) if (j.state === "new" || j.state === "started") endJob(j, "failed");
    });
  }
  const { trees, refs, busy } = tidy(run, project);
  if (busy.length > 0) throw new Problem([`A program still uses these folders. Close it, then run this again:\n${busy.map((tree) => `- ${tree}`).join("\n")}`, ...notes].join("\n\n"));
  if (purge) {
    try { rmSync(run.dir, { recursive: true, force: true, maxRetries: 3 }); } catch (error) { throw new Problem(`Could not remove all of ${run.path()}: ${(error as Error).message}`); }
  }
  return [`Cleaned ${run.id}: removed ${trees} worktree(s) and ${refs} ref(s)${purge ? `, and ${run.path()}` : `. Plan, state and reports are still in ${run.path()}`}.`, ...notes].join("\n\n");
}
