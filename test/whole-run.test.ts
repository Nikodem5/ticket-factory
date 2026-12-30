import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ADD, lab, RUN, spec, ticket } from "./lab.ts";

test("a run goes from tickets to a finished branch, with a fix round on the way", (t) => {
  const lb = lab(t);
  const started = lb.plan([ticket("add"), ticket("double", ["add"]), ticket("negate", ["add"])], {
    add: spec("add", "add", "add(1, 2) === 3"),
    double: spec("double", "double", "double(2) === 4"),
    negate: spec("negate", "negate", "negate(2) === -2"),
    feature: `import { double } from "../src/double.mjs";\n${spec("negate", "negate", "negate(double(2)) === -4")}`,
  });
  assert.match(started, /START 1 agent/); // the two others wait for "add"
  assert.match(started, /add-code-1/);

  // The coder sees its own tests, but not the ones of the feature.
  const first = lb.agent("add-code-1", (dir, text) => {
    assert.match(text, /test\/add\.test\.mjs/);
    assert.doesNotMatch(text, /feature\.test/);
    assert.equal(existsSync(join(dir, "test/double.test.mjs")), false);
    lb.code({ "src/add.mjs": ADD, "src/base.mjs": "export const zero = 0; // touched\n" })(dir);
  });
  assert.match(first.handIn.text, /may not change these files[\s\S]*src\/base\.mjs/);
  lb.code({ "src/base.mjs": "export const zero = 0;\n", "test/add.test.mjs": "// gone\n" })(first.dir);
  assert.match(lb.factory(first.dir, "submit", RUN, "add-code-1").text, /tests are locked[\s\S]*test\/add\.test\.mjs/);
  lb.code({ "test/add.test.mjs": spec("add", "add", "add(1, 2) === 3") })(first.dir);
  assert.match(lb.factory(first.dir, "submit", RUN, "add-code-1").text, /ACCEPTED/);
  assert.match(lb.dispatcher("finished", "add-code-1"), /add-review-1/);

  const parallel = lb.done("add-review-1", lb.review("add-review-1", "Verdict: pass\n\n## Notes\n\nFine."));
  assert.match(parallel, /START 2 agent/);
  assert.match(parallel, /claude-sonnet/);
  assert.match(parallel, /gemini-helium/);
  assert.equal(lb.dispatcher("finished", "add-review-1"), parallel); // reporting twice changes nothing

  // A bug needs a failing test. The next coder gets that test.
  lb.done("double-code-1", lb.code({ "src/double.mjs": "export const double = (a) => a * a;\n" }));
  const proof = (truth: string) => ({ "test/review-double.test.mjs": spec("double", "double", truth) });
  const weak = lb.agent("double-review-1", lb.review("double-review-1", "Verdict: bugs\n\nWrong for 3.", proof("double(2) === 4")));
  assert.match(weak.handIn.text, /passes, so it proves nothing/);
  lb.write(join(lb.runDir, "suites", "double-review-1"), proof("double(3) === 6"));
  assert.match(lb.factory(weak.dir, "submit", RUN, "double-review-1").text, /ACCEPTED/);
  assert.match(lb.dispatcher("finished", "double-review-1"), /double-code-2/);
  lb.done("double-code-2", (dir) => {
    assert.ok(existsSync(join(dir, "test/review-double.test.mjs")));
    lb.code({ "src/double.mjs": "export const double = (a) => a + a;\n" })(dir);
  });
  lb.done("double-review-2", lb.review("double-review-2", "Verdict: pass"));

  lb.done("negate-code-1", lb.code({ "src/negate.mjs": "export const negate = (a) => -a;\n" }));
  const end = lb.done("negate-review-1", lb.review("negate-review-1", "Verdict: pass"));
  assert.match(end, /^DONE\. The feature is on the local branch factory\/sums/);
  assert.match(lb.git(lb.project, "ls-tree", "-r", "--name-only", "factory/sums"), /src\/negate\.mjs[\s\S]*test\/feature\.test\.mjs/);
  assert.equal(lb.git(lb.project, "status", "--porcelain"), "");
  assert.equal(lb.git(lb.project, "branch", "--show-current"), "main");
});
