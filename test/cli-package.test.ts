import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";

const ROOT = join(import.meta.dirname, "..");
const BIN = join("bin", "ticket-factory.mjs");
const { version } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));

function tempFolder(t: TestContext) {
  const folder = realpathSync.native(mkdtempSync(join(tmpdir(), "factory-package-")));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

/** The command of one copy of the package, with a home folder of its own. */
function command(root: string, home: string) {
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, USERPROFILE: home };
  delete env.FACTORY_HOME;
  delete env.FACTORY_HARNESS;
  return (...args: string[]) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [join(root, BIN), ...args], { cwd: home, env, encoding: "utf8", input: "" });
    return { ok: status === 0, text: stdout + stderr };
  };
}

/** npm is a .cmd file on Windows, so it needs a shell. */
function pack(options: string): { filename: string; files: { path: string }[] } {
  const result = spawnSync(`npm pack --json ${options}`, { cwd: ROOT, shell: true, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout)[0];
}

/** Unpacks the real tarball where npm would put it. */
function installed(t: TestContext, ...parents: string[]) {
  const home = tempFolder(t);
  const { filename } = pack(`--pack-destination "${home}"`);
  const modules = join(home, ...parents, "node_modules");
  mkdirSync(modules, { recursive: true });
  const unpacked = spawnSync("tar", ["-xzf", filename], { cwd: home, encoding: "utf8" }); // relative, because GNU tar takes "C:" for a host
  assert.equal(unpacked.status, 0, unpacked.stderr);
  const root = join(modules, "ticket-factory");
  renameSync(join(home, "package"), root);
  return { home, root, copy: join(home, ".factory", ".package"), run: command(root, home) };
}

test("the command works from a clone", (t) => {
  const home = tempFolder(t);
  const run = command(ROOT, home);
  assert.match(run("--help").text, /^Usage: ticket-factory <command>/);
  assert.deepEqual(run("--version"), { ok: true, text: `${version}\n` });
  assert.match(run("setup", "--list").text, /factory-review +none/);
  assert.match(run("setup", "--help").text, /^Usage: npm run setup -- /);

  const before = run("doctor");
  assert.equal(before.ok, false);
  assert.match(before.text, /not linked anywhere\. Run: npm run setup/);
  assert.ok(run("install").ok);
  assert.match(run("doctor").text, /pass +skill factory +linked/);
  assert.equal(realpathSync.native(join(home, ".claude", "skills", "factory")), realpathSync.native(join(ROOT, "skills", "factory")));
  assert.ok(!existsSync(join(home, ".factory", ".package")), "a clone needs no copy");
});

test("the other commands go to factory.ts, and a typo goes nowhere", (t) => {
  const run = command(ROOT, tempFolder(t));
  const missing = run("check", "shop/gift-cards");
  assert.equal(missing.ok, false);
  assert.match(missing.text, /^PROBLEM: /);
  assert.match(run("status", "nonsense").text, /"nonsense" is not a run/);
  assert.deepEqual(run("setpu"), { ok: false, text: 'PROBLEM: There is no command "setpu". See ticket-factory --help.\n' });

  const names = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].map((match) => match[1]).sort();
  const main = readFileSync(join(ROOT, "skills", "factory", "scripts", "factory.ts"), "utf8").split("function main(")[1]!;
  const lists = /const FOR_AGENTS[\s\S]*?const COMMANDS.*/.exec(readFileSync(join(ROOT, BIN), "utf8"))![0];
  assert.deepEqual(names(lists, /"([\w-]+)"/g), [...names(main, /case "([\w-]+)"/g), "new"].sort(), "the command knows all commands of factory.ts");
});

test("the package contains what runs, and nothing else", () => {
  const files = pack("--dry-run").files.map(({ path }) => path);
  for (const file of ["bin/ticket-factory.mjs", "skills/factory/SKILL.md", "skills/factory/models.json", "skills/factory/scripts/factory.ts", "skills/factory-review/SKILL.md", "docs/design.md", "docs/guide.md", "docs/next-steps.md", "LICENSE", "THIRD_PARTY_NOTICES.md"]) {
    assert.ok(files.includes(file), file);
  }
  assert.deepEqual(files.filter((file) => !/^(bin|skills)\/|^docs\/(design|guide|next-steps)\.md$|^(package\.json|README\.md|LICENSE|CHANGELOG\.md|GLOSSARY\.md|THIRD_PARTY_NOTICES\.md)$/.test(file)), []);
});

test("an npm install works from a copy, which an update refreshes", (t) => {
  const { home, root, copy, run } = installed(t);
  assert.deepEqual(run("--version"), { ok: true, text: `${version}\n` });
  assert.ok(!existsSync(copy), "--version changes nothing");

  const done = run("setup", "--harness", "claude-code", "--preset", "claude-only", "--targets", "claude", "--yes");
  assert.ok(done.ok, done.text);
  assert.doesNotMatch(done.text, /npx/);
  const skill = join(home, ".claude", "skills", "factory");
  assert.equal(realpathSync.native(skill), realpathSync.native(join(copy, "skills", "factory")));
  assert.match(run("doctor").text, /pass +skill factory +linked/);
  assert.match(run("setup", "--help").text, /^Usage: ticket-factory setup \[options\]/);
  assert.match(run("status", "nonsense").text, /"nonsense" is not a run/);

  writeFileSync(join(root, "skills", "factory", "SKILL.md"), "new version");
  writeFileSync(join(copy, "skills", "factory", "scripts", "old.ts"), "");
  run("setup", "--list");
  assert.equal(readFileSync(join(skill, "SKILL.md"), "utf8"), "new version");
  assert.ok(!existsSync(join(skill, "scripts", "old.ts")));

  // What agents do: they run the script through the link, without the package.
  rmSync(root, { recursive: true });
  const direct = spawnSync(process.execPath, [join(skill, "scripts", "factory.ts")], { encoding: "utf8" });
  assert.match(direct.stdout, /^Usage: node factory\.ts/, direct.stderr);
});

test("npx says that its command goes away, but the links stay", (t) => {
  const { home, root, run } = installed(t, "_npx", "0123abcd");
  const done = run("setup", "--targets", "agents", "--yes");
  assert.ok(done.ok, done.text);
  assert.match(done.text, /temporary cache of npx[\s\S]*npm i -g ticket-factory/);
  rmSync(root, { recursive: true });
  assert.ok(existsSync(join(home, ".agents", "skills", "factory", "SKILL.md")));
});
