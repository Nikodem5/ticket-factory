/** Chooses harness, models and skill folders, and checks the installation. Run: npm run setup, or npm run doctor. */
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chosenHarness, commandTemplate, harness, HARNESSES, locate, readConfig, usableTargets, type Harness } from "./harnesses.ts";
import { HOME, Problem, readModels, type Role, type Target } from "./run.ts";

const SKILLS = resolve(import.meta.dirname, "..", "..");
/** An npm install runs from a copy in ~/.factory/.package, see bin/ticket-factory.mjs. */
const INSTALLED = basename(resolve(SKILLS, "..")) === ".package";
const SETUP = INSTALLED ? "ticket-factory setup" : "npm run setup";
const ROLES: Role[] = ["plan-check", "dispatch", "tests", "code", "review"];
const CONFIG = join(HOME, "config.json");
const MODELS = join(HOME, "models.json");

/** Pi and dsh read ~/.agents. Gemini with Antigravity, and Claude Code, have their own folder and ignore it. */
const TARGETS: Record<string, string> = { claude: ".claude/skills", gemini: ".gemini/config/skills", agents: ".agents/skills" };

type Models = Record<Role, Target[]>;
const one = (providerInstanceId: string, model: string, options?: Target["options"]): Target[] => [{ providerInstanceId, model, ...(options && { options }) }];
const everywhere = (targets: Target[]) => Object.fromEntries(ROLES.map((role) => [role, targets])) as Models;

const PRESETS: Record<string, { what: string; models: () => Models }> = {
  multi: { what: "Claude, DeepSeek and Gemini, as in the factory's own models.json", models: () => JSON.parse(readFileSync(new URL("../models.json", import.meta.url), "utf8")) },
  "claude-only": { what: "Opus checks plans, writes tests and reviews, Sonnet codes, Haiku dispatches", models: () => ({
    ...everywhere(one("claudeAgent", "claude-opus-5-6", { effort: "medium" })),
    dispatch: one("claudeAgent", "claude-haiku-5-5"),
    code: one("claudeAgent", "claude-sonnet-5-6", { effort: "medium" }),
  }) },
  "gemini-only": { what: "Gemini in Antigravity for every role", models: () => everywhere(one("antigravity", "gemini-helium", { thought_level: "medium" })) },
  "deepseek-only": { what: "DeepSeek in Pi for every role", models: () => everywhere(one("pi", "deepseek/deepseek-flash", { thinking: "high" })) },
  "dsh-only": { what: "the model of your dsh profile for every role", models: () => everywhere(one("dsh", "inherit")) },
};

/** What the user chose. Anything that is missing stays as it is. */
export interface Choices { harness?: string; preset?: string; models: string[]; targets?: string[]; skills?: string[] }

// ---------------------------------------------------------------- skills

const skillNames = () => readdirSync(SKILLS).filter((name) => existsSync(join(SKILLS, name, "SKILL.md")));

function pickSkills(names: string[] | undefined, otherwise: string[]) {
  const all = skillNames();
  if (!names) return otherwise;
  if (names.includes("all")) return all;
  const unknown = names.find((name) => !all.includes(name));
  if (unknown) throw new Problem(`There is no skill "${unknown}". Use "all" or some of: ${all.join(", ")}.`);
  return names;
}

/** "claude", "gemini", "agents", or the path of a folder. */
function folderOf(target: string) {
  if (Object.hasOwn(TARGETS, target)) return join(homedir(), TARGETS[target]!);
  if (!/[\\/]/.test(target)) throw new Problem(`Unknown target "${target}". Use ${Object.keys(TARGETS).join(", ")}, none, or the path of a folder.`);
  return resolve(target.replace(/^~(?=[\\/])/, () => homedir()));
}
const foldersOf = (targets: string[]) => (targets.includes("none") ? [] : targets.map(folderOf));
const knownFolders = () => [...new Set([...foldersOf(Object.keys(TARGETS)), ...(readConfig().skillFolders ?? [])])];

type Link = "none" | "ok" | "broken" | "elsewhere" | "folder";
function linkState(link: string, skill: string): Link {
  const entry = lstatSync(link, { throwIfNoEntry: false });
  if (!entry) return "none";
  if (!entry.isSymbolicLink()) return "folder";
  if (!existsSync(link)) return "broken";
  return realpathSync.native(link) === realpathSync.native(join(SKILLS, skill)) ? "ok" : "elsewhere";
}

function linkSkill(folder: string, skill: string) {
  const link = join(folder, skill);
  const state = linkState(link, skill);
  if (state === "broken") unlinkSync(link);
  else if (state !== "none") return `Already there, not changed: ${link}${state === "ok" ? "" : " (not from this copy of the factory)"}`;
  mkdirSync(folder, { recursive: true });
  symlinkSync(join(SKILLS, skill), link, "junction"); // on Windows, a junction needs no administrator rights
  return `Linked ${link} -> ${join(SKILLS, skill)}`;
}

/** Removes only links that lead to this copy of the factory, or nowhere. */
function uninstall(folders: string[], skills: string[]) {
  const lines = folders.flatMap((folder) => skills.flatMap((skill) => {
    const link = join(folder, skill);
    const state = linkState(link, skill);
    if (state === "none") return [];
    if (state !== "ok" && state !== "broken") return [`Kept, because it isn't a link to this copy of the factory: ${link}`];
    unlinkSync(link);
    return [`Removed ${link}`];
  }));
  return [...(lines.length > 0 ? lines : ["No skills were linked."]), `Settings and runs are still in ${HOME}.`].join("\n");
}

function listSkills() {
  const rows = knownFolders().flatMap((folder) => skillNames().map((skill) => [skill, linkState(join(folder, skill), skill), folder]));
  return grid(["Skill", "Link", "Folder"], rows);
}

// ---------------------------------------------------------------- settings

const EFFORT: Record<string, string> = { claudeAgent: "effort", pi: "thinking", antigravity: "thought_level", dsh: "effort" };

/** "code=pi/deepseek/deepseek-flash@high,claudeAgent/claude-sonnet-5-6" */
function parseModels(text: string): [Role, Target[]] {
  const [role, models] = text.split(/=(.*)/s) as [Role, string | undefined];
  const targets = (models ?? "").split(",").map((part): Target | undefined => {
    const [, providerInstanceId, model, effort] = /^([^/@\s]+)\/([^@\s]+)(?:@(\w+))?$/.exec(part.trim()) ?? [];
    return providerInstanceId && model ? { providerInstanceId, model, ...(effort && { options: { [EFFORT[providerInstanceId] ?? "effort"]: effort } }) } : undefined;
  });
  if (!ROLES.includes(role) || targets.some((target) => !target)) throw new Problem(`"${text}" is not a model choice. Expected <role>=<provider>/<model>[@effort], for example code=claudeAgent/claude-sonnet-5-6@medium. Roles: ${ROLES.join(", ")}.`);
  return [role, targets as Target[]];
}

function presetModels(name: string): Models {
  if (!Object.hasOwn(PRESETS, name)) throw new Problem(`Unknown preset "${name}". Use one of: ${Object.keys(PRESETS).join(", ")}.`);
  return PRESETS[name]!.models();
}

function readOwnModels(): Partial<Models> {
  if (!existsSync(MODELS)) return {};
  let own: unknown;
  try { own = JSON.parse(readFileSync(MODELS, "utf8")); } catch (error) { throw new Problem(`${MODELS} is not valid JSON: ${(error as Error).message}`); }
  if (typeof own !== "object" || own === null || Array.isArray(own)) throw new Problem(`${MODELS} must contain an object.`);
  for (const [role, targets] of Object.entries(own)) {
    if (!ROLES.includes(role as Role)) throw new Problem(`${MODELS} has the unknown role "${role}". Roles: ${ROLES.join(", ")}.`);
    if (!Array.isArray(targets) || targets.length === 0 || targets.some((t) => typeof t?.providerInstanceId !== "string" || typeof t.model !== "string")) throw new Problem(`"${role}" in ${MODELS} must be a list of models, each with a providerInstanceId and a model.`);
  }
  return own as Partial<Models>;
}

/** Keeps a copy of what was there, because people edit these files by hand. */
function writeSettings(file: string, data: unknown) {
  const text = `${JSON.stringify(data, null, 2)}\n`;
  const old = existsSync(file) ? readFileSync(file, "utf8") : undefined;
  if (old === text) return `Already right, not changed: ${file}`;
  mkdirSync(HOME, { recursive: true });
  if (old !== undefined) copyFileSync(file, `${file}.bak`);
  writeFileSync(file, text);
  return `Wrote ${file}${old === undefined ? "" : ` (before: ${file}.bak)`}`;
}

/** Checks all choices first, so that a typo changes nothing. */
function apply(choices: Choices): string {
  const config = readConfig();
  if (choices.harness) config.harness = harness(choices.harness).name;
  const changed = choices.models.map(parseModels);
  const models = choices.preset ? presetModels(choices.preset) : changed.length > 0 ? readOwnModels() : undefined;
  for (const [role, targets] of changed) models![role] = targets;
  const skills = pickSkills(choices.skills, ["factory"]);
  const linked = knownFolders().filter((folder) => skillNames().some((skill) => linkState(join(folder, skill), skill) === "ok"));
  const folders = choices.targets ? foldersOf(choices.targets) : linked.length > 0 ? linked : foldersOf(Object.keys(TARGETS));
  const custom = folders.filter((folder) => !knownFolders().includes(folder));
  if (custom.length > 0) config.skillFolders = [...(config.skillFolders ?? []), ...custom];

  const lines = [
    ...(choices.harness || custom.length > 0 ? [writeSettings(CONFIG, config)] : []),
    ...(models ? [writeSettings(MODELS, models)] : []),
    ...folders.flatMap((folder) => skills.map((skill) => linkSkill(folder, skill))),
  ];
  if (choices.harness || models) {
    try {
      const h = chosenHarness();
      if (choices.harness && h.name !== choices.harness) lines.push(`FACTORY_HARNESS is set, so new runs use ${h.name} and not ${choices.harness}.`);
      lines.push(...modelNotes(h).map((note) => `Note: ${note}`));
    } catch (error) {
      if (!(error instanceof Problem)) throw error;
      lines.push(`Note: ${error.message}`); // saved all the same: the other half may come with the next call
    }
  }
  return lines.join("\n");
}

/** Roles whose models don't fit the harness. Its fallback is fine when it is the same provider: then the session chooses the model. */
function modelNotes(h: Harness): string[] {
  const models = { ...readModels(), ...readOwnModels() };
  const wrong = ROLES.filter((role) => role !== "dispatch").filter((role) =>
    h.fallback && usableTargets(h, role, models[role])[0] === h.fallback && !models[role].some((t) => t.providerInstanceId === h.fallback!.providerInstanceId));
  return wrong.length > 0 ? [`${h.name} can't start the models of ${wrong.join(", ")}. It uses ${h.fallback!.model} for them.`] : [];
}

// ---------------------------------------------------------------- questions

export type Ask = (question: string) => Promise<string>;

/** Asks for everything that no option has answered. Changes nothing. */
export async function wizard(choices: Choices, ask: Ask, say: (text: string) => void): Promise<Choices | undefined> {
  const until = async <T>(question: string, read: (answer: string) => T): Promise<T> => {
    for (;;) {
      const answer = (await ask(question)).trim(); // not in the try: a closed terminal ends the questions
      try { return read(answer); } catch (error) {
        if (!(error instanceof Problem)) throw error;
        say(error.message);
      }
    }
  };
  const choose = (title: string, options: [name: string, what: string][], standard: string) => {
    say(`\n${title}\n${options.map(([name, what], i) => `  ${i + 1}. ${name}${what && `: ${what}`}`).join("\n")}`);
    return until(`Number or name [${standard}]: `, (answer) => {
      const found = options.find(([name], i) => answer === name || answer === String(i + 1))?.[0];
      if (answer && !found) throw new Problem(`"${answer}" is not on the list.`);
      return found ?? standard;
    });
  };
  const words = (answer: string) => answer.split(/[,\s]+/).filter(Boolean);

  const result = { ...choices };
  result.harness ??= await choose("Which program runs your agents?", Object.keys(HARNESSES).map((name) => [name, ""]), readConfig().harness ?? "t3-code");
  if (!result.preset && result.models.length === 0) {
    const preset = await choose("Which models should the roles use?", [["keep", existsSync(MODELS) ? `what is in ${MODELS}` : "the factory's own list, also when it changes"],
      ...Object.entries(PRESETS).map(([name, { what }]): [string, string] => [name, what])], "keep");
    if (preset !== "keep") result.preset = preset;
    for (;;) {
      const text = await until("Change a role, like code=claudeAgent/claude-sonnet-5-6@medium. Empty to go on: ", (answer) => { if (answer) parseModels(answer); return answer; });
      if (!text) break;
      result.models = [...result.models, text];
    }
  }
  result.skills ??= await until(`\nWhich skills? ${skillNames().join(", ")}, or all. The factory finds the others itself [factory]: `, (answer) => pickSkills(answer ? words(answer) : undefined, ["factory"]));
  if (!result.targets) {
    say(`\nWhere should they be linked?\n${Object.entries(TARGETS).map(([name, path]) => `  ${name}: ~/${path}`).join("\n")}\n  or the path of another folder, or none`);
    result.targets = await until("Names, separated by commas [where they are now, or all three]: ", (answer) => {
      const targets = answer.split(",").map((part) => part.trim()).filter(Boolean);
      foldersOf(targets);
      return targets.length > 0 ? targets : undefined;
    });
  }
  say(`\nHarness: ${result.harness}\nModels: ${[result.preset ?? "as they are", ...result.models].join(", ")}\nSkills: ${result.skills.join(", ")}\nFolders: ${result.targets?.join(", ") ?? "where they are now, or all three"}`);
  return until("Save this? [Y/n]: ", (answer) => {
    if (/^(y|yes)?$/i.test(answer)) return result;
    if (/^(n|no)$/i.test(answer)) return undefined;
    throw new Problem("Answer y or n.");
  });
}

async function askInTerminal(choices: Choices) {
  const lines = createInterface({ input: process.stdin, output: process.stdout });
  const closed = new Promise<never>((_, reject) => { lines.once("close", () => reject(new Problem("Stopped. Nothing was changed."))); });
  closed.catch(() => {}); // closing it at the end is not a problem
  try { return await wizard(choices, (question) => Promise.race([closed, lines.question(question)]), console.log); } finally { lines.close(); }
}

// ---------------------------------------------------------------- doctor

type Row = [status: "pass" | "warn" | "fail" | "skip", what: string, detail: string];

function grid(head: string[], rows: string[][]) {
  const widths = head.map((_, i) => Math.max(...[head, ...rows].map((row) => row[i]!.length)));
  return [head, widths.map((w) => "-".repeat(w)), ...rows].map((row) => row.map((cell, i) => cell.padEnd(widths[i]!)).join("  ").trimEnd()).join("\n");
}

function attempt(what: string, check: () => Row): Row {
  try { return check(); } catch (error) {
    if (!(error instanceof Problem)) throw error;
    return ["fail", what, error.message];
  }
}

function found(program: string) {
  try { return locate(program); } catch { return undefined; }
}

function checkGh(): Row {
  const gh = found("gh");
  if (!gh) return ["warn", "gh", 'not installed. Runs need "github": false in plan.json'];
  const ok = spawnSync(gh, ["auth", "status"], { stdio: "ignore", timeout: 15_000, windowsHide: true }).status === 0;
  return ok ? ["pass", "gh", "logged in"] : ["warn", "gh", "not logged in, or no connection. Run: gh auth login"];
}

/** The programs that the harness starts, and what it means when one is missing. */
function checkAgents(): Row[] {
  const needed = new Map<string, Row[0]>();
  try {
    const h = chosenHarness();
    const app = { "claude-code": "claude", antigravity: "agy", dsh: "dsh" }[h.name];
    if (app) needed.set(app, "warn"); // the harness may also be a desktop app
    const models = { ...readModels(), ...readOwnModels() };
    if (h.name === "cli") for (const role of ROLES) if (role !== "dispatch") for (const target of usableTargets(h, role, models[role])) needed.set(commandTemplate(target, role)![0]!, "fail");
  } catch (error) { if (!(error instanceof Problem)) throw error; } // the rows for the settings report it
  return [...new Set(["claude", "dsh", "agy", "pi", ...needed.keys()])].map((program): Row => {
    const file = found(program);
    if (file) return ["pass", program, file];
    const status = needed.get(program);
    return status ? [status, program, "not on the PATH, but your settings use it"] : ["skip", program, "not installed, and not needed"];
  });
}

function checkSkills(folders: string[]): Row[] {
  const details: Record<Link, Row | undefined> = { none: undefined, ok: ["pass", "", "linked"], broken: ["fail", "", `the link leads nowhere. Run: ${SETUP}`],
    elsewhere: ["warn", "", "leads to another copy of the factory"], folder: ["warn", "", "is a folder and not a link, so it doesn't update"] };
  const rows = folders.flatMap((folder) => skillNames().flatMap((skill): Row[] => {
    const detail = details[linkState(join(folder, skill), skill)];
    return detail ? [[detail[0], `skill ${skill}`, `${detail[2]}: ${join(folder, skill)}`]] : [];
  }));
  return rows.some(([, what]) => what === "skill factory") ? rows : [...rows, ["fail", "skill factory", `not linked anywhere. Run: ${SETUP}`]];
}

export function doctor(targets?: string[]): { ok: boolean; text: string } {
  const git = spawnSync("git", ["--version"], { encoding: "utf8", windowsHide: true });
  const rows: Row[] = [
    [Number(process.versions.node.split(".")[0]) >= 24 ? "pass" : "fail", "Node.js", `${process.versions.node}, needs 24 or newer`],
    git.status === 0 ? ["pass", "git", git.stdout.trim().replace("git version ", "")] : ["fail", "git", "not installed"],
    checkGh(),
    ...checkAgents(),
    attempt("config.json", () => {
      readConfig();
      return ["pass", "config.json", `harness ${chosenHarness().name}${process.env.FACTORY_HARNESS ? ", from FACTORY_HARNESS" : existsSync(CONFIG) ? `, from ${CONFIG}` : ", the default"}`];
    }),
    attempt("models.json", () => {
      const from = existsSync(MODELS) ? MODELS : "the factory's own list";
      const models = { ...readModels(), ...readOwnModels() };
      let h: Harness;
      try { h = chosenHarness(); } catch { return ["warn", "models.json", `${from}. Not compared with the harness, because config.json has a problem`]; }
      for (const role of ROLES) if (role !== "dispatch") usableTargets(h, role, models[role]);
      const notes = modelNotes(h);
      return notes.length > 0 ? ["warn", "models.json", notes.join(" ")] : ["pass", "models.json", from];
    }),
    ...(() => { try { return checkSkills(targets ? foldersOf(targets) : knownFolders()); } catch { return checkSkills(foldersOf(Object.keys(TARGETS))); } })(),
  ];
  const count = (status: Row[0]) => rows.filter((row) => row[0] === status).length;
  return { ok: count("fail") === 0, text: `${grid(["Status", "Check", "Detail"], rows)}\n\n${count("pass")} passed, ${count("warn")} warning(s), ${count("fail")} failed.` };
}

// ---------------------------------------------------------------- command line

const HELP = `Usage: ${SETUP}${INSTALLED ? "" : " --"} [options]

Without options it asks. With some, it asks for the rest. Without a terminal or with --yes, it asks nothing and leaves the rest as it is.

--harness <name>    what starts the agents: ${Object.keys(HARNESSES).join(", ")}
--preset <name>     models of all roles: ${Object.keys(PRESETS).join(", ")}
--model <choice>    models of one role, like code=claudeAgent/claude-sonnet-5-6@medium. Separate several with commas. Can be repeated
--targets <list>    where to link the skills: ${Object.keys(TARGETS).join(", ")}, a path, or none. Default: where they are now, or all three
--skills <list>     which skills: ${skillNames().join(", ")}, or all. Default: factory
--yes               ask nothing
--list              show the skills and where they are linked
--uninstall         remove the links, from --targets and --skills if given
--doctor            check the installation`;

export async function setup(args: string[]): Promise<void> {
  try {
    const { values } = parseArgs({ args, options: {
      harness: { type: "string" }, preset: { type: "string" }, model: { type: "string", multiple: true }, targets: { type: "string" }, skills: { type: "string" },
      yes: { type: "boolean", short: "y" }, list: { type: "boolean" }, uninstall: { type: "boolean" }, doctor: { type: "boolean" }, help: { type: "boolean", short: "h" },
    } });
    const items = (name: "targets" | "skills") => {
      const list = values[name]?.split(",").map((item) => item.trim()).filter(Boolean);
      if (list?.length === 0) throw new Problem(`--${name} is empty.`);
      return list;
    };
    const choices: Choices = { harness: values.harness, preset: values.preset, models: values.model ?? [], targets: items("targets"), skills: items("skills") };
    const settings = choices.harness !== undefined || choices.preset !== undefined || choices.models.length > 0;
    if ([values.list, values.uninstall, values.doctor].filter(Boolean).length > 1 || ((values.list || values.uninstall || values.doctor) && settings)) throw new Problem("--list, --uninstall and --doctor work alone, without other settings.");
    if (values.help) return console.log(HELP);
    if (values.list) return console.log(listSkills());
    if (values.uninstall) return console.log(uninstall(choices.targets ? foldersOf(choices.targets) : knownFolders(), pickSkills(choices.skills, skillNames())));
    if (values.doctor) {
      const { ok, text } = doctor(choices.targets);
      if (!ok) process.exitCode = 1;
      return console.log(text);
    }
    if (args.length === 0 && !process.stdin.isTTY) throw new Problem(`There is no terminal to ask in. Use options:\n\n${HELP}`);
    const chosen = values.yes || !process.stdin.isTTY ? choices : await askInTerminal(choices);
    console.log(chosen ? apply(chosen) : "Nothing was changed.");
  } catch (error) {
    if (!(error instanceof Problem || (error as NodeJS.ErrnoException).code?.startsWith("ERR_PARSE_ARGS"))) throw error;
    console.error(`PROBLEM: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && realpathSync.native(process.argv[1]) === realpathSync.native(fileURLToPath(import.meta.url))) await setup(process.argv.slice(2));
