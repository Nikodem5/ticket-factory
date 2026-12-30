import assert from "node:assert/strict";
import { test } from "node:test";
import { ADD, lab, spec, ticket } from "./lab.ts";

test("failing feature tests become one more ticket", (t) => {
  const lb = lab(t);
  lb.plan([ticket("add")], { add: spec("add", "add", "add(1, 2) === 3"), feature: spec("add", "add", "add('1', 2) === 3") });
  lb.done("add-code-1", lb.code({ "src/add.mjs": ADD }));
  assert.match(lb.done("add-review-1", lb.review("add-review-1", "Verdict: pass")), /feature-code-1/);
  lb.done("feature-code-1", (dir, text) => {
    assert.match(text, /tests for the whole feature fail/);
    lb.code({ "src/add.mjs": "export const add = (a, b) => Number(a) + Number(b);\n" })(dir);
  });
  assert.match(lb.done("feature-review-1", lb.review("feature-review-1", "Verdict: pass")), /^DONE/);
});
