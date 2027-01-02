import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";

const SCRIPTS = join(import.meta.dirname, "..", "skills", "factory", "scripts");

/** A home folder of its own, so that nothing touches the real one. */
function sandbox(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), "factory-home-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, USERPROFILE: home };
  delete env.FACTORY_HOME;
  delete env.FACTORY_HARNESS;
  const script = (name: string) => (...args: string[]) => {
    const result = spawnSync(process.execPath, [join(SCRIPTS, name), ...args], { env, encoding: "utf8", input: "" });
    return { ok: result.status === 0, text: result.stdout + result.stderr };
  };
  const json = (name: string) => JSON.parse(readFileSync(join(home, ".factory", name), "utf8"));
  const write = (name: string, text: string) => { mkdirSync(join(home, ".factory"), { recursive: true }); writeFileSync(join(home, ".factory", name), text); };
  const linked = () => [".claude/skills", ".gemini/config/skills", ".agents/skills"].filter((folder) => existsSync(join(home, folder, "factory", "SKILL.md")));
  return { home, env, setup: script("setup.ts"), install: script("install.ts"), factory: script("factory.ts"), json, write, linked };
}

test("options set up one harness with one provider, and link only where they say", (t) => {
  const box = sandbox(t);
  const done = box.setup("--harness", "claude-code", "--preset", "claude-only", "--targets", "claude", "--yes");
  assert.ok(done.ok, done.text);
  assert.doesNotMatch(done.text, /Note:/);
  assert.deepEqual(box.json("config.json"), { harness: "claude-code" });
  const models = box.json("models.json");
  assert.deepEqual(Object.keys(models), ["plan-check", "dispatch", "tests", "code", "review"]);
  assert.ok(Object.values(models).flat().every((target) => (target as { providerInstanceId: string }).providerInstanceId === "claudeAgent"));
  assert.deepEqual(box.linked(), [".claude/skills"]);

  // Later calls change only what they name, and don't bring back links that the user left out.
  const again = box.setup("--harness", "antigravity");
  assert.match(again.text, /config\.json\.bak[\s\S]*Already there[\s\S]*Note: antigravity can't start the models of plan-check, tests, code, review\. It uses inherit/);
  assert.deepEqual(box.json("models.json"), models);
  assert.deepEqual(box.json("config.json.bak"), { harness: "claude-code" });
  assert.deepEqual(box.linked(), [".claude/skills"]);
});

test("each preset is complete and stays with its provider", (t) => {
  const box = sandbox(t);
  for (const [preset, harness, providers] of [["gemini-only", "antigravity", ["antigravity"]], ["deepseek-only", "cli", ["pi"]], ["dsh-only", "dsh", ["dsh"]], ["multi", "t3-code", ["antigravity", "claudeAgent", "pi"]]] as const) {
    const done = box.setup("--harness", harness, "--preset", preset, "--targets", "none", "--yes");
    assert.ok(done.ok, done.text);
    assert.doesNotMatch(done.text, /Note:/);
    const models: Record<string, { providerInstanceId: string }[]> = box.json("models.json");
    assert.equal(Object.keys(models).length, 5);
    assert.deepEqual([...new Set(Object.values(models).flat().map((target) => target.providerInstanceId))].sort(), providers);
  }
  assert.deepEqual(box.linked(), []);
});

test("a role can get its own models, and other settings are kept", (t) => {
  const box = sandbox(t);
  box.write("config.json", '{ "cli": { "timeoutMinutes": 5 } }');
  box.write("models.json", '{ "review": [{ "providerInstanceId": "claudeAgent", "model": "opus" }] }');
  assert.ok(box.setup("--harness", "cli", "--model", "code=pi/deepseek/deepseek-flash@high,claudeAgent/sonnet", "--targets", "none").ok);
  assert.deepEqual(box.json("config.json"), { cli: { timeoutMinutes: 5 }, harness: "cli" });
  assert.deepEqual(box.json("models.json"), {
    review: [{ providerInstanceId: "claudeAgent", model: "opus" }],
    code: [{ providerInstanceId: "pi", model: "deepseek/deepseek-flash", options: { thinking: "high" } }, { providerInstanceId: "claudeAgent", model: "sonnet" }],
  });
});

test("a typo changes nothing", (t) => {
  const box = sandbox(t);
  for (const [args, problem] of [
    [["--harness", "cursor"], /Unknown harness "cursor"/], [["--harness", "cli", "--preset", "gpt"], /Unknown preset "gpt"/],
    [["--harness", "cli", "--targets", "cluade"], /Unknown target "cluade"/], [["--harness", "cli", "--model", "coder=pi/x"], /not a model choice/],
    [["--harness", "cli", "--skills", "x"], /no skill "x"/], [["--hraness", "cli"], /Unknown option/], [["--uninstall", "--harness", "cli"], /work alone/], [[], /no terminal to ask in/],
  ] as const) {
    const refused = box.setup(...args);
    assert.equal(refused.ok, false);
    assert.match(refused.text, /^PROBLEM: /);
    assert.match(refused.text, problem);
  }
  assert.equal(existsSync(join(box.home, ".factory")), false);
  assert.deepEqual(box.linked(), []);
});

test("uninstall removes only links to this copy, and remembers other folders", (t) => {
  const box = sandbox(t);
  const own = join(box.home, "my skills");
  assert.ok(box.setup("--targets", `claude,${own}`, "--skills", "factory,factory-code", "--yes").ok);
  assert.deepEqual(box.json("config.json"), { skillFolders: [own] });
  assert.match(box.setup("--list").text, /factory-code +ok +.*my skills/);

  const foreign = join(box.home, ".agents/skills/factory");
  mkdirSync(foreign, { recursive: true });
  writeFileSync(join(foreign, "SKILL.md"), "mine");
  const removed = box.setup("--uninstall");
  assert.equal(removed.text.match(/^Removed /gm)?.length, 4);
  assert.match(removed.text, /Kept, because[^\n]*\.agents/);
  assert.equal(existsSync(join(own, "factory")), false);
  assert.ok(existsSync(join(foreign, "SKILL.md")));
  assert.ok(existsSync(join(SCRIPTS, "..", "SKILL.md"))); // the link went, not what it leads to
  assert.match(box.install("--uninstall", "--targets", "claude").text, /No skills were linked/);
});

test("doctor reports problems in settings and links, and fails only for real ones", (t) => {
  const box = sandbox(t);
  assert.match(box.factory("doctor").text, /fail +skill factory +not linked anywhere/);

  assert.ok(box.setup("--harness", "claude-code", "--preset", "claude-only", "--targets", "claude", "--yes").ok);
  const good = box.factory("doctor");
  assert.ok(good.ok, good.text);
  for (const line of [/^pass +Node\.js /m, /^pass +git /m, /^(pass|warn) +gh /m, /^pass +config\.json +harness claude-code/m, /^pass +models\.json/m, /^pass +skill factory +linked/m, /0 failed\.$/m]) assert.match(good.text, line);

  box.write("config.json", '{ "harness": "cli", "cli": { "commands": { "code": ["no-such-agent"] } } }');
  const missing = box.setup("--doctor");
  assert.equal(missing.ok, false);
  assert.match(missing.text, /^fail +no-such-agent +not on the PATH/m);

  box.write("config.json", "{");
  box.write("models.json", '{ "coder": [] }');
  symlinkSync(join(box.home, "gone"), join(box.home, ".claude/skills/factory-code"), "junction");
  const broken = box.setup("--doctor", "--targets", "claude");
  assert.equal(broken.ok, false);
  for (const line of [/^fail +config\.json .*not valid JSON/m, /^fail +models\.json .*unknown role "coder"/m, /^fail +skill factory-code +the link leads nowhere/m]) assert.match(broken.text, line);
});

test("the wizard asks for what is missing, and asks again after a mistake", async (t) => {
  process.env.FACTORY_HOME = sandbox(t).home; // before the import, which reads it
  t.after(() => { delete process.env.FACTORY_HOME; });
  const { wizard } = await import("../skills/factory/scripts/setup.ts");
  const said: string[] = [];
  const answers = (...list: string[]) => async () => { assert.ok(list.length > 0, "one question too many"); return list.shift()!; };
  const say = (text: string) => { said.push(text); };

  assert.deepEqual(await wizard({ models: [] }, answers("9", "2", "claude-only", "code=x", "code=claudeAgent/haiku", "", "", "cluade", "claude, gemini", ""), say),
    { harness: "claude-code", preset: "claude-only", models: ["code=claudeAgent/haiku"], skills: ["factory"], targets: ["claude", "gemini"] });
  assert.match(said.join("\n"), /"9" is not on the list[\s\S]*"code=x" is not a model choice[\s\S]*Unknown target "cluade"/);
  const given = { harness: "dsh", preset: "dsh-only", models: [], skills: ["factory"], targets: ["agents"] };
  assert.deepEqual(await wizard(given, answers("y"), say), given);
  assert.equal(await wizard(given, answers("n"), say), undefined);
  assert.deepEqual(await wizard({ models: [] }, answers("", "", "", "", "", ""), say), { harness: "t3-code", models: [], skills: ["factory"], targets: undefined });
});

test("the wizard changes nothing when the terminal is closed halfway", (t) => {
  const box = sandbox(t);
  const play = `process.stdin.isTTY = true; const { setup } = await import(${JSON.stringify(pathToFileURL(join(SCRIPTS, "setup.ts")).href)}); await setup([]);`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", play], { env: box.env, encoding: "utf8", input: "2\n" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /^PROBLEM: Stopped\. Nothing was changed\.\s*$/);
  assert.equal(existsSync(join(box.home, ".factory")), false);
});
