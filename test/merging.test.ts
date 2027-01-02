import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ADD, lab, spec, ticket } from "./lab.ts";

test("tickets that don't fit together go back to the coder", (t) => {
  const lb = lab(t);
  // Both pass alone. "limit" fails its locked test once "add" is merged on the feature branch.
  const tickets = [ticket("add"), ticket("limit")];
  lb.plan(tickets, { add: spec("add", "add", "add(1, 2) === 3"), limit: spec("limit", "limit", "limit === 1"), feature: spec("limit", "limit", "limit === 1") });
  const fragile = `import { existsSync } from "node:fs";\nexport const limit = existsSync("src/add.mjs") ? 0 : 1;\n`;
  lb.done("add-code-1", lb.code({ "src/add.mjs": ADD }));
  lb.done("limit-code-1", lb.code({ "src/limit.mjs": fragile }));
  lb.done("add-review-1", lb.review("add-review-1", "Verdict: pass"));
  assert.match(lb.done("limit-review-1", lb.review("limit-review-1", "Verdict: pass")), /limit-code-2/);
  lb.done("limit-code-2", (dir, text) => {
    assert.match(text, /not together with the feature branch/);
    lb.git(dir, "merge", "--quiet", "--no-edit", "factory/sums");
    lb.code({ "src/limit.mjs": "export const limit = 1;\n" })(dir);
  });
  assert.match(lb.done("limit-review-2", lb.review("limit-review-2", "Verdict: pass")), /^DONE/);
});

test("quickVerify runs on submit and merge, while full verify runs only at start and finish", (t) => {
  const lb = lab(t);
  const log = join(lb.runDir, "checks.log");
  const record = (label: string) => `node -e "require('node:fs').appendFileSync('${log.replaceAll("\\", "/")}', '${label}\\n')"`;
  const events = () => readFileSync(log, "utf8").trim().split("\n").filter(Boolean);

  lb.plan([ticket("add"), ticket("double", ["add"])], {
    add: spec("add", "add", "add(1, 2) === 3"),
    double: spec("double", "double", "double(2) === 4"),
    feature: spec("double", "double", "double(3) === 6"),
  }, {
    quickVerify: [record("quick")],
    verify: [record("full"), "node --test"],
  });

  // Baseline full verify ran once in start().
  assert.deepEqual(events(), ["full"]);

  // Coder submission runs quickVerify, not full verify.
  lb.done("add-code-1", lb.code({ "src/add.mjs": ADD }));
  assert.deepEqual(events(), ["full", "quick"]);

  // Per-ticket merge runs quickVerify + locked tests, not full verify.
  assert.match(lb.done("add-review-1", lb.review("add-review-1", "Verdict: pass")), /double-code-1/);
  assert.deepEqual(events(), ["full", "quick", "quick"]);

  // Second ticket submission runs quickVerify, not full verify.
  lb.done("double-code-1", lb.code({ "src/double.mjs": "export const double = (a) => a + a;\n" }));
  assert.deepEqual(events(), ["full", "quick", "quick", "quick"]);

  // Final merge runs quickVerify, then finish() runs full verify once.
  assert.match(lb.done("double-review-1", lb.review("double-review-1", "Verdict: pass")), /^DONE/);
  assert.deepEqual(events(), ["full", "quick", "quick", "quick", "quick", "full"]);
});
