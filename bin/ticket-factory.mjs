#!/usr/bin/env node
/** The `ticket-factory` command. Runs the scripts in skills/factory/scripts, from a clone or from an npm install. */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = resolve(import.meta.dirname ?? ".", "..");
const FOR_AGENTS = ["started", "finished", "retry", "accept", "begin", "submit", "stuck", "exec"];
const COMMANDS = ["new", "check", "plan-check", "start", "next", "run", "status", "summary", "clean", ...FOR_AGENTS];

const HELP = `Usage: ticket-factory <command>

setup [options]        choose the harness, the models and where the skill is linked. setup --help lists the options
install                only link the skill, and keep the settings
doctor                 check the installation

In your project, where a run is named project/name:
new <name>             make a folder for a plan
check <run>            check the form of the plan
plan-check <run>       let an agent look for gaps in the plan
start <run>            start the run
next <run>             show what to do next
run <run> [--dry-run]  start all agents as processes, for the cli harness
status <run>           progress, time and cost. summary shows the same
clean <run> [--purge]  give up a run that isn't done, and remove its worktrees and refs

--help, --version

Agents use more commands: ${FOR_AGENTS.join(", ")}.`;

/**
 * Node.js runs no TypeScript inside node_modules, and npx deletes its folder at some point.
 * So an npm install works from a copy that stays. setup.ts knows it by the name ".package".
 */
function permanentCopy() {
  const copy = join(process.env.FACTORY_HOME ?? join(homedir(), ".factory"), ".package");
  const filesIn = (folder) => existsSync(folder) ? readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1)) : [];
  const files = filesIn(join(ROOT, "skills"));
  for (const file of ["package.json", ...files.map((name) => join("skills", name))]) {
    const [from, to] = [readFileSync(join(ROOT, file)), join(copy, file)];
    if (existsSync(to) && from.equals(readFileSync(to))) continue;
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, from);
  }
  for (const old of filesIn(join(copy, "skills"))) if (!files.includes(old)) rmSync(join(copy, "skills", old));
  return copy;
}

/** Answers itself, or returns the script to run. */
function main([command, ...args]) {
  if (Number(process.versions.node.split(".")[0]) < 24) throw new Error(`ticket-factory needs Node.js 24 or newer. This is ${process.versions.node}.`);
  if (!command || command === "--help" || command === "-h" || command === "help") return console.log(HELP);
  if (command === "--version" || command === "-v") return console.log(JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version);

  const [script, options] = command === "setup" ? ["setup.ts", args] : command === "install" ? ["install.ts", args] : command === "doctor" ? ["setup.ts", ["--doctor", ...args]] : ["factory.ts", [command, ...args]];
  if (script === "factory.ts" && !COMMANDS.includes(command)) throw new Error(`There is no command "${command}". See ticket-factory --help.`);

  const folders = ROOT.split(sep);
  const root = folders.includes("node_modules") ? permanentCopy() : ROOT;
  if (folders.includes("_npx") && script !== "factory.ts") {
    console.error(`Note: this runs from the temporary cache of npx. The skill is linked to a copy in ${root}, so the links keep working.\nBut there is no ticket-factory command afterwards. To get it, and to update later: npm i -g ticket-factory\n`);
  }
  const file = join(root, "skills", "factory", "scripts", script);
  process.argv = [process.argv[0], file, ...options];
  return file;
}

let script;
try { script = main(process.argv.slice(2)); } catch (error) {
  console.error(`PROBLEM: ${error.message}`);
  process.exitCode = 1;
}
if (script) await import(pathToFileURL(script).href); // in this process, so that Ctrl+C and questions work as usual
