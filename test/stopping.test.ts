import assert from "node:assert/strict";
import { test } from "node:test";
import { ADD, lab, RUN, spec, ticket } from "./lab.ts";

test("the run stops for the user, and continues with their answer", (t) => {
  const lb = lab(t);
  lb.plan([ticket("add")], { add: spec("add", "add", "add(1, 2) === 3"), feature: spec("add", "add", "add(2, 2) === 4") });

  // One agent ends without handing in: another model gets the job.
  lb.dispatcher("started", "add-code-1", "task");
  assert.match(lb.dispatcher("finished", "add-code-1"), /claude-sonnet/);
  lb.dispatcher("started", "add-code-2", "task");
  const dir = lb.worktree();
  assert.ok(lb.factory(dir, "begin", RUN, "add-code-2").ok);
  assert.ok(lb.factory(dir, "stuck", RUN, "add-code-2", "The ticket contradicts its test.").ok);
  assert.match(lb.dispatcher("finished", "add-code-2"), /^STOPPED[\s\S]*contradicts its test/);
  assert.match(lb.dispatcher("retry", "add", "Follow the test."), /add-code-3/);
  lb.done("add-code-3", (work, text) => {
    assert.match(text, /The user decided: Follow the test\./);
    lb.code({ "src/add.mjs": ADD })(work);
  });

  // Two fix rounds are the limit. The user can still accept the ticket as it is.
  for (const round of [1, 2, 3]) {
    const job = `add-review-${round}`;
    const text = lb.done(job, lb.review(job, "Verdict: bugs\n\nWrong.", { [`test/r${round}.test.mjs`]: spec("add", "add", `add(0, ${round}) === "never"`) }));
    if (round === 3) { assert.match(text, /^STOPPED[\s\S]*after 2 fix rounds/); break; }
    lb.done(`add-code-${round + 3}`, lb.code({ "src/add.mjs": `export const add = (a, b) => (a === 0 && b <= ${round} ? "never" : a + b);\n` }));
  }
  assert.match(lb.dispatcher("accept", "add"), /^DONE/);
});
