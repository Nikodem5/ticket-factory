import assert from "node:assert/strict";
import { test } from "node:test";
import { ADD, lab, spec, ticket } from "./lab.ts";

test("tickets that don't fit together go back to the coder", (t) => {
  const lb = lab(t);
  // Both pass alone. "limit" makes the project's own test fail once "add" is there.
  const tickets = [ticket("add"), { ...ticket("limit"), files: ["src/limit.mjs", "test/limit-all.test.mjs"] }];
  lb.plan(tickets, { add: spec("add", "add", "add(1, 2) === 3"), limit: spec("limit", "limit", "limit === 1"), feature: spec("limit", "limit", "limit === 1") });
  const both = `import { existsSync } from "node:fs";\nimport { test } from "node:test";\ntest("alone", () => { if (existsSync("src/add.mjs")) throw new Error("not together"); });\n`;
  lb.done("add-code-1", lb.code({ "src/add.mjs": ADD }));
  lb.done("limit-code-1", lb.code({ "src/limit.mjs": "export const limit = 1;\n", "test/limit-all.test.mjs": both }));
  lb.done("add-review-1", lb.review("add-review-1", "Verdict: pass"));
  assert.match(lb.done("limit-review-1", lb.review("limit-review-1", "Verdict: pass")), /limit-code-2/);
  lb.done("limit-code-2", (dir, text) => {
    assert.match(text, /not together with the feature branch/);
    lb.git(dir, "merge", "--quiet", "--no-edit", "factory/sums");
    lb.git(dir, "rm", "--quiet", "test/limit-all.test.mjs");
    lb.git(dir, "commit", "--quiet", "-m", "Drop the wrong test");
  });
  assert.match(lb.done("limit-review-2", lb.review("limit-review-2", "Verdict: pass")), /^DONE/);
});
