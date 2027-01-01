/** How each harness starts agents. The state machine in factory.ts doesn't know the difference. See docs/design.md. */
import { spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, statSync, writeSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { HOME, Problem, type Job, type Role, type Target } from "./run.ts";

/** One job, ready to be given to an agent. */
export interface Work {
  id: string;
  run: string;
  role: Job["role"];
  target: Target;
  prompt: string;
  /** The worktree, when the script makes it. */
  folder: string;
  /** The factory command that runs this job as a CLI process. */
  exec: string;
}

/** What "start" hands over to the dispatcher. */
export interface Launch {
  run: string;
  title: string;
  project: string;
  target: Target;
  message: string;
  /** The factory command that does the dispatching without an agent. */
  drive: string;
}

export interface Harness {
  name: string;
  /** Who makes an agent's worktree. What the script makes, it also removes. */
  worktrees: "harness" | "script";
  /** What to do with the output of `delegate`, as the end of a sentence. */
  how: string;
  /** What starting an agent returns. */
  handle: string;
  accepts(target: Target, role: Role): boolean;
  /** Used for a role when the harness accepts none of its models. */
  fallback?: Target;
  launch(launch: Launch): string;
  delegate(work: Work): string;
}

export interface Config {
  harness?: string;
  /** Folders besides the usual ones where "setup" linked skills. */
  skillFolders?: string[];
  cli?: { commands?: Record<string, string[]>; timeoutMinutes?: number };
}

const block = (content: unknown) => `\`\`\`\n${typeof content === "string" ? content : JSON.stringify(content, null, 2)}\n\`\`\``;
const effortOf = ({ options = {} }: Target) => options.effort ?? options.thinking ?? options.thought_level;
const inSession = (fresh: string) => ({ message }: Launch) =>
  `Now you are the dispatcher. Do what this message says, in this session:\n\n${block(message)}\n\n${fresh}`;

const t3Code: Harness = {
  name: "t3-code",
  worktrees: "harness",
  how: "call delegate_task with exactly these arguments",
  handle: "taskId",
  accepts: () => true,
  launch: ({ run, title, target, message }) => `Now call t3_thread_launch with exactly these arguments:\n\n${block({
    title,
    modelSelection: { instanceId: target.providerInstanceId, model: target.model, options: target.options ?? {} },
    workspaceStrategy: { type: "root" },
    clientRequestId: `${run}/dispatch`,
    message,
  })}`,
  delegate: ({ id, run, role, target, prompt }) => block({
    title: `${id} (${run})`,
    role: role === "code" ? "implementation" : role === "tests" ? "test" : "review",
    mode: "async", isolation: "worktree", clientRequestId: `${run}/${id}`, target,
    task: prompt,
  }),
};

/** The Agent tool takes the name of a model family, not an exact version. */
const claudeFamily = (model: string) => /\b(opus|sonnet|haiku)\b/.exec(model)?.[1];

const claudeCode: Harness = {
  name: "claude-code",
  worktrees: "harness",
  how: "call the Agent tool with exactly these arguments",
  handle: "agent id",
  accepts: ({ model }) => claudeFamily(model) !== undefined,
  fallback: { providerInstanceId: "claudeAgent", model: "sonnet" },
  launch: inSession("A new session with a cheaper model can do it too: start `claude --model haiku` in the project and paste the message."),
  delegate: ({ id, run, target, prompt }) => block({
    description: `${id} (${run})`,
    subagent_type: "general-purpose",
    model: claudeFamily(target.model),
    ...(effortOf(target) !== undefined && { effort: effortOf(target) }),
    isolation: "worktree",
    run_in_background: true,
    prompt,
  }),
};

const ROLE_NAMES: Record<Job["role"], string> = { "plan-check": "Plan checker", tests: "Test writer", code: "Coder", review: "Reviewer" };

/** invoke_subagent takes a size and not an exact model. */
const geminiSize = (model: string) => (/flash[-_]lite/.test(model) ? "flash_lite" : /\b(flash|pro|inherit)\b/.exec(model)?.[1]);

const antigravity: Harness = {
  name: "antigravity",
  worktrees: "harness",
  how: "call invoke_subagent with exactly these arguments",
  handle: "conversation id",
  accepts: ({ providerInstanceId, model }) => providerInstanceId === "antigravity" && geminiSize(model) !== undefined,
  fallback: { providerInstanceId: "antigravity", model: "inherit" },
  launch: inSession("A new conversation with a cheaper model can do it too: paste the message there."),
  delegate: ({ id, run, role, target, prompt }) => block({
    Subagents: [{
      TypeName: "self",
      Role: `${ROLE_NAMES[role]}: ${id} (${run})`,
      Workspace: "branch", // a git worktree of its own. "share" would put the agent into the user's checkout
      Model: geminiSize(target.model),
      Prompt: prompt,
    }],
  }),
};

const dsh: Harness = {
  name: "dsh",
  worktrees: "script", // its subagent tool takes a folder, but doesn't make one
  how: "call the subagent tool with exactly these arguments",
  handle: "child id",
  accepts: ({ providerInstanceId }) => providerInstanceId === "dsh",
  fallback: { providerInstanceId: "dsh", model: "inherit" },
  launch: inSession("The session has to stay open until the run is done, so use the web or desktop profile. `dsh --profile headless` ends after one answer, and its subagents with it."),
  delegate: ({ id, run, target, prompt, folder, exec }) => {
    const [provider, ...model] = target.model.split("/");
    return `${block({
      description: `${id} (${run})`,
      cwd: folder,
      // dsh refuses these fields unless its profile turns model selection on.
      ...(model.length > 0 && { provider, model: model.join("/"), ...(effortOf(target) !== undefined && { reasoning_effort: effortOf(target) }) }),
      prompt,
    })}\n\nWithout a subagent tool, run this in the background instead. It uses \`dsh --profile headless\` and reports the start and the end itself, so follow its output and skip "started" and "finished":\n\n${exec}`;
  },
};

const cli: Harness = {
  name: "cli",
  worktrees: "script",
  how: "run this command in the background",
  handle: "process id",
  accepts: (target, role) => commandTemplate(target, role) !== undefined,
  launch: ({ drive }) => `Now run this command in the background, because it can take hours. It starts all agents itself, until the run is done or the user has to decide:\n\n${block(drive)}`,
  delegate: ({ exec }) => block(exec),
};

export const HARNESSES: Record<string, Harness> = Object.fromEntries([t3Code, claudeCode, antigravity, dsh, cli].map((h) => [h.name, h]));

export function harness(name: string): Harness {
  if (!Object.hasOwn(HARNESSES, name)) throw new Problem(`Unknown harness "${name}". Use one of: ${Object.keys(HARNESSES).join(", ")}.`);
  return HARNESSES[name]!;
}

export function readConfig(): Config {
  const file = join(HOME, "config.json");
  if (!existsSync(file)) return {};
  let config: Config | null;
  try { config = JSON.parse(readFileSync(file, "utf8")); } catch (error) { throw new Problem(`${file} is not valid JSON: ${(error as Error).message}`); }
  if (typeof config !== "object" || config === null || Array.isArray(config)) throw new Problem(`${file} must contain an object.`);
  for (const [name, command] of Object.entries(config.cli?.commands ?? {})) {
    if (!Array.isArray(command) || command.length === 0 || command.some((part) => typeof part !== "string")) throw new Problem(`The command "${name}" in ${file} must be a list of strings: the program and its arguments.`);
  }
  const minutes = config.cli?.timeoutMinutes;
  if (minutes !== undefined && !(typeof minutes === "number" && minutes > 0)) throw new Problem(`"timeoutMinutes" in ${file} must be a number above 0.`);
  return config;
}

/** The harness for new runs. A started run keeps the one it started with. */
export const chosenHarness = () => harness(process.env.FACTORY_HARNESS || (readConfig().harness ?? t3Code.name));

/** The models of a role that the harness can start. */
export function usableTargets(h: Harness, role: Role, targets: Target[]): Target[] {
  const usable = targets.filter((target) => h.accepts(target, role));
  if (usable.length > 0) return usable;
  if (h.fallback) return [h.fallback];
  throw new Problem(`The ${h.name} harness has no command for the role "${role}". Add one under "cli.commands" in ${join(HOME, "config.json")}, with the name of the role or of a providerInstanceId in models.json.`);
}

// ---------------------------------------------------------------- command line agents

/** By providerInstanceId. The prompt goes to stdin, unless {prompt} is an argument. None of these switches permission checks off. */
const COMMANDS: Record<string, string[]> = {
  claudeAgent: ["claude", "-p", "--model", "{model}", "--effort", "{effort}", "--permission-mode", "auto", "--permission-prompts", "none", "--add-dir", "{run}"],
  pi: ["pi", "-p", "--model", "{model}", "--thinking", "{effort}"],
  antigravity: ["agy", "--model", "{model}", "--effort", "{effort}", "--mode", "auto", "--add-dir", "{run}", "--print", "{prompt}"],
  dsh: ["dsh", "--profile", "headless", "--permission-mode", "workspace-write", "--approval-policy", "never", "--add-dir", "{git}", "--add-dir", "{run}", "-"],
};

export function commandTemplate(target: Target, role: Role): string[] | undefined {
  const all = { ...COMMANDS, ...readConfig().cli?.commands };
  return [role, target.providerInstanceId].filter((name) => Object.hasOwn(all, name)).map((name) => all[name])[0];
}

export interface CliCommand { program: string; args: string[]; cwd: string; input: string }

/** `runDir` and `gitDir` are the folders outside the worktree that an agent has to write to. */
export function cliCommand(work: Pick<Work, "id" | "role" | "target" | "prompt" | "folder">, runDir: string, gitDir: string): CliCommand {
  const template = commandTemplate(work.target, work.role);
  if (!template) throw new Problem(`There is no command for "${work.target.providerInstanceId}".`);
  const values: Record<string, string> = { model: work.target.model, effort: String(effortOf(work.target) ?? "medium"),
    prompt: work.prompt, job: work.id, run: runDir, git: gitDir };
  const [program, ...args] = template.map((part) => part.replace(/\{(\w+)\}/g, (all, name: string) => values[name] ?? all));
  return { program: program!, args, cwd: work.folder, input: template.some((part) => part.includes("{prompt}")) ? "" : work.prompt };
}

export const showCommand = ({ program, args, cwd, input }: CliCommand) =>
  `cd ${JSON.stringify(cwd)}\n${[program, ...args].map((part) => (/^[\w./:@=-]+$/.test(part) ? part : JSON.stringify(part))).join(" ")}${input ? `\nstdin: ${JSON.stringify(input)}` : ""}`;

/** The full path of a program. Windows needs it to tell real programs from .cmd files, which only a shell can start. */
export function locate(program: string): string {
  const endings = process.platform === "win32" ? [".exe", ".cmd", ".bat", ""] : [""];
  const folders = /[\\/]/.test(program) ? [""] : (process.env.PATH ?? "").split(delimiter).filter(Boolean);
  for (const folder of folders) for (const ending of endings) {
    const file = folder ? join(folder, program + ending) : program + ending;
    if (ending === "" && process.platform === "win32" && !/\.(exe|cmd|bat|com)$/i.test(file)) continue;
    if (statSync(file, { throwIfNoEntry: false })?.isFile()) return file;
  }
  throw new Problem(`"${program}" isn't installed, or not on the PATH.`);
}

/** Starts an agent as a process and writes its output to a file. `ended` never rejects: what was handed in decides, not how the process ended. */
export function startCli(command: CliCommand, log: string): { pid: number | undefined; ended: Promise<void> } {
  const file = locate(command.program);
  const shell = /\.(cmd|bat)$/i.test(file);
  if (shell && command.args.some((arg) => /["%\r\n]/.test(arg))) throw new Problem(`${file} can't take an argument with quotes, % or line breaks. Leave {prompt} out of its command, so that the prompt goes to stdin.`);
  const minutes = readConfig().cli?.timeoutMinutes ?? 60;
  mkdirSync(dirname(log), { recursive: true });
  const out = openSync(log, "w");
  writeSync(out, `${showCommand(command)}\n\n`);
  const options = { cwd: command.cwd, stdio: ["pipe", out, out] as ["pipe", number, number], windowsHide: true };
  const child = shell ? spawn([file, ...command.args].map((part) => `"${part}"`).join(" "), { ...options, shell: true }) : spawn(file, command.args, options);
  child.stdin!.on("error", () => {}); // it may end without reading the prompt
  child.stdin!.end(command.input);
  const ended = new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      writeSync(out, `\nStopped after ${minutes} minutes.\n`);
      // On Windows, killing only the shell would leave the agent running.
      if (process.platform === "win32" && child.pid) spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore", windowsHide: true });
      else child.kill("SIGKILL");
    }, minutes * 60_000);
    const end = (note: string) => {
      clearTimeout(timer);
      writeSync(out, `\n${note}\n`);
      closeSync(out);
      resolve();
    };
    child.once("error", (error) => end(`Could not start: ${error.message}`));
    child.once("exit", (code, signal) => end(`Ended with ${signal ?? `exit code ${code}`}.`));
  });
  return { pid: child.pid, ended };
}
