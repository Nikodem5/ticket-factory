import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const INSTALL = join(import.meta.dirname, "..", "skills", "factory", "scripts", "install.ts");

test("the installer links the skill where Pi, Gemini and Claude Code look for it", (t) => {
  const home = mkdtempSync(join(tmpdir(), "factory-home-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const install = () => spawnSync(process.execPath, [INSTALL], { env: { ...process.env, HOME: home, USERPROFILE: home }, encoding: "utf8" });

  assert.equal(install().status, 0);
  for (const folder of [".agents/skills", ".gemini/config/skills", ".claude/skills"]) {
    assert.ok(existsSync(join(home, folder, "factory", "SKILL.md")), folder);
  }
  const again = install();
  assert.equal(again.status, 0);
  assert.equal(again.stdout.match(/Already there/g)?.length, 3);
});
