/** Links the factory skill into the folders where agents look for skills. Run: npm run install:factory */
import { existsSync, lstatSync, mkdirSync, symlinkSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const source = resolve(import.meta.dirname, "..");
// Pi, Gemini and Claude Code each have their own folder. Gemini ignores ~/.agents/skills.
for (const agent of [".agents", ".gemini/config", ".claude"]) {
  const folder = join(homedir(), agent, "skills");
  const link = join(folder, "factory");
  if (existsSync(link) || lstatSync(link, { throwIfNoEntry: false })) {
    console.log(`Already there, not changed: ${link}`);
    continue;
  }
  mkdirSync(folder, { recursive: true });
  symlinkSync(source, link, "junction"); // on Windows, a junction needs no administrator rights
  console.log(`Linked ${link} -> ${source}`);
}
