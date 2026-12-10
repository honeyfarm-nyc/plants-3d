import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { catalogue, schema } from "../src/describe.js";
import { formFields, presets, project, segmentId, stages } from "../src/project.js";

const cli = fileURLToPath(new URL("../apps/cli/main.js", import.meta.url));
const run = args => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });

test("root settings validate, default to none, and belong to woody plants", () => {
  const defaults = project({});
  assert.deepEqual([defaults.roots, defaults.rootFlare, defaults.buttress, defaults.rootSize, defaults.rootSpread], [0, 0, 0, 0.45, 1]);
  assert.throws(() => project({ roots: 17 }), error => error.field === "roots");
  assert.throws(() => project({ roots: 2.5 }), error => error.field === "roots");
  assert.throws(() => project({ buttress: 2 }), error => error.field === "buttress");
  assert.deepEqual(stages.find(stage => stage.name === "Roots").fields, ["rootFlare", "roots", "rootSize", "rootSpread", "buttress"]);
  assert.deepEqual(formFields.roots, ["woody"]);
  assert.ok(segmentId.test("root-1") && segmentId.test("root-16") && !segmentId.test("root-0") && !segmentId.test("root-1/twig-1"));
  assert.match("root-3", new RegExp(schema().properties.pruned.items.pattern));
  assert.equal(catalogue().parameters.buttress.flag, "--buttress");
  assert.ok(presets["moreton-bay-fig"].settings.buttress > 0 && presets["english-oak"].settings.roots > 0);
});

test("CLI grows, prunes and pins roots", () => {
  const result = run(["inspect", "--roots", "4", "--root-flare", "0.5", "--prune", "root-2", "--pin", "root-1=1,0,0", "--json"]);
  assert.equal(result.status, 0, result.stderr);
  const { segments } = JSON.parse(result.stdout).result;
  const roots = segments.filter(segment => segment.id.startsWith("root-"));
  assert.deepEqual(roots.map(root => root.id), ["root-1", "root-3", "root-4"]);
  const pinned = roots[0];
  assert.ok(Math.abs(pinned.end[0] - pinned.start[0] - 1) < 1e-9, "a pin sets the root's tip offset");
});
