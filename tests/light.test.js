import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { catalogue, schema } from "../src/describe.js";
import { fields, project, segmentId, stages } from "../src/project.js";

const cli = fileURLToPath(new URL("../apps/cli/main.js", import.meta.url));
const run = args => JSON.parse(spawnSync(process.execPath, [cli, ...args, "--json"], { encoding: "utf8" }).stdout);

test("light competition and regrowth settings default off and validate", () => {
  const state = project({});
  assert.equal(state.selfShading, 0);
  assert.equal(state.regrowth, 0);
  assert.deepEqual(state.prunedAt, {});
  assert.ok(stages.find(stage => stage.id === "branches").fields.includes("selfShading"));
  assert.equal(fields.regrowth.max, 1);
  assert.throws(() => project({ selfShading: 2 }), error => error.field === "selfShading");
  const neighbor = project({ volumes: [{ kind: "neighbor", min: [1, 0, -1], max: [3, 5, 1] }] }).volumes[0];
  assert.equal(neighbor.strength, 0.7, "neighbor crowns default to 0.7 density");
  assert.throws(() => project({ volumes: [{ kind: "neighbor", min: [1, 0, -1], max: [3, 5, 1], strength: 2 }] }),
    error => error.field === "volumes.0.strength");
});

test("regrowth shoots have segment IDs, and cuts carry their maturity", () => {
  for (const id of ["branch-2/regrowth-1", "branch-2/twig-1/regrowth-2/twig-3", "trunk/twig-1/regrowth-1"]) assert.ok(segmentId.test(id), id);
  for (const id of ["branch-2/regrowth-3", "trunk/regrowth"]) assert.ok(!segmentId.test(id), id);
  const state = project({ pruned: ["branch-2", "branch-3"], prunedAt: { "branch-2": 0.4, "branch-9": 0.5 } });
  assert.deepEqual(state.prunedAt, { "branch-2": 0.4 }, "entries for unpruned segments are dropped");
  assert.throws(() => project({ pruned: ["branch-2"], prunedAt: { "branch-2": 1.5 } }), error => error.field === "prunedAt");
  assert.throws(() => project({ prunedAt: [] }), error => error.field === "prunedAt");
});

test("describe and schema document the light simulation, neighbors, and dated cuts", () => {
  const info = catalogue();
  assert.equal(info.parameters.selfShading.flag, "--self-shading");
  assert.match(info.parameters.regrowth.description, /regrowth-1/);
  assert.ok(Object.keys(info.edits).some(flag => flag.includes("ID@AGE")));
  assert.ok(Object.keys(info.edits).some(flag => flag.startsWith("--volume neighbor")));
  const props = schema().properties;
  assert.ok(props.prunedAt);
  assert.ok(props.volumes.items.oneOf.some(item => item.properties.kind.const === "neighbor"));
});

test("the CLI dates cuts, restores them, and adds neighbor crowns", () => {
  const state = run(["project", "--prune", "branch-4@0.3", "--prune", "branch-5", "--regrowth", "0.6"]).result;
  assert.deepEqual(state.pruned.sort(), ["branch-4", "branch-5"]);
  assert.deepEqual(state.prunedAt, { "branch-4": 0.3 });
  assert.equal(state.regrowth, 0.6);
  assert.equal(run(["project", "--prune", "branch-4@2"]).error.field, "prunedAt");
  assert.equal(run(["project", "--volume", "neighbor:1,0,-1,3,5,1,0.6"]).result.volumes[0].strength, 0.6);
});

test("pruning with regrowth replaces the cut with two shoots after the cut's maturity", () => {
  const stats = args => run(["inspect", "--branches", "6", "--twigs", "2", "--regrowth", "0.8", ...args]).stats.segments;
  const intact = stats([]);
  const early = stats(["--age", "0.4", "--prune", "branch-3@0.5"]);
  assert.equal(early, run(["inspect", "--branches", "6", "--twigs", "2", "--age", "0.4"]).stats.segments, "grows normally before the cut");
  assert.ok(stats(["--prune", "branch-3@0.5"]) > intact - 3, "regrowth replaces most of what was cut");
  assert.ok(stats(["--prune", "branch-3@0.5", "--regrowth", "0"]) <= intact - 3, "without regrowth the cut stays bare");
});
