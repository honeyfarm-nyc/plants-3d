import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { catalogue, schema } from "../src/describe.js";
import { crowns, crownShapes, project, segmentId } from "../src/project.js";

const cli = fileURLToPath(new URL("../apps/cli/main.js", import.meta.url));
const inspect = args => JSON.parse(spawnSync(process.execPath, [cli, "inspect", ...args, "--json"], { encoding: "utf8", maxBuffer: 1 << 28 }).stdout);

test("projects validate crown generators, envelopes, and junction welding", () => {
  const state = project({});
  assert.deepEqual([state.crown, state.crownShape, state.weld], ["procedural", "ellipsoid", 0], "classic trees by default");
  assert.deepEqual(Object.keys(crowns), ["procedural", "colonization"]);
  assert.deepEqual(Object.keys(crownShapes), ["ellipsoid", "cone", "dome", "column", "vase"]);
  for (const [data, field] of [[{ crown: "lsystem" }, "crown"], [{ crownShape: "heart" }, "crownShape"], [{ weld: 2 }, "weld"],
    [{ attractors: 10 }, "attractors"], [{ crownBase: 1 }, "crownBase"]]) {
    assert.throws(() => project(data), error => error.field === field, field);
  }
});

test("colonization segment IDs stay editable, and older IDs still validate", () => {
  for (const id of ["trunk", "branch-1", "branch-12/twig-3/twig-1", "trunk/twig-2", "branch-3/twig-14/twig-120/twig-2"]) {
    assert.ok(segmentId.test(id) || id === "trunk", id);
  }
  for (const id of ["branch-0", "branch-1/twig-0", "branch-1/twig-1000", "leaf-1", "branch-1/" + Array(13).fill("twig-1").join("/")]) {
    assert.ok(!segmentId.test(id), id);
  }
  const deep = "branch-2/twig-7/twig-11";
  assert.deepEqual(project({ crown: "colonization", pruned: [deep] }).pruned, [deep]);
});

test("describe, schema, and the CLI expose the crown generator", () => {
  const info = catalogue();
  assert.deepEqual(info.parameters.crown.values, ["procedural", "colonization"]);
  assert.equal(info.parameters.crownShape.flag, "--crown-shape");
  assert.ok(info.parameters.weld.description && info.parameters.attractors.description);
  assert.deepEqual(schema().properties.crown.enum, ["procedural", "colonization"]);
  const crown = inspect(["--crown", "colonization", "--crown-shape", "cone", "--height", "8", "--attractors", "300", "--weld", "0.5"]);
  assert.equal(crown.ok, true);
  assert.equal(crown.result.project.crown, "colonization");
  assert.ok(crown.result.segments.length > 10);
  assert.ok(crown.result.segments.every(item => item.id === "trunk" || segmentId.test(item.id)), "every generated ID is editable");
  const id = crown.result.segments.find(item => item.id.split("/").length === 3)?.id ?? crown.result.segments.at(-1).id;
  const pruned = inspect(["--crown", "colonization", "--crown-shape", "cone", "--height", "8", "--attractors", "300", "--prune", id]);
  assert.ok(pruned.result.segments.every(item => item.id !== id && !item.id.startsWith(id + "/")), "pruning works on deep IDs");
  assert.equal(inspect(["--crown", "fractal"]).error.field, "crown");
});
