import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { catalogue, schema } from "../src/describe.js";
import { forms, leafSources, project } from "../src/project.js";

const cli = fileURLToPath(new URL("../apps/cli/main.js", import.meta.url));
const run = args => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });

test("projects default to the woody form and validate growth forms and centimetre sizes", () => {
  const state = project({});
  assert.equal(state.form, "woody");
  assert.equal(state.leafWidth, 0.48);
  assert.deepEqual(Object.keys(forms), ["woody", "stem", "rosette", "grass", "fern", "succulent", "bulb", "climber", "palm", "cactus", "bamboo"]);
  const seedling = project({ form: "stem", height: 0.01, stemDiameter: 0.0005, leafSize: 0.005, leaves: 64 });
  assert.equal(seedling.height, 0.01, "1 cm plants are valid");
  assert.throws(() => project({ form: "lichen" }), error => error.field === "form" && error.allowed.includes("rosette"));
  assert.throws(() => project({ leafAngle: 95 }), error => error.field === "leafAngle");
  assert.throws(() => project({ stemDiameter: 0 }), error => error.field === "stemDiameter");
  const legacy = project({ version: 1, height: 8 });
  assert.equal(legacy.form, "woody", "older projects load as woody plants");
});

test("describe and schema document the growth forms and new dimensions", () => {
  const info = catalogue();
  assert.deepEqual(info.parameters.form.values, ["woody", "stem", "rosette", "grass", "fern", "succulent", "bulb", "climber", "palm", "cactus", "bamboo"]);
  assert.equal(info.parameters.form.flag, "--form");
  assert.equal(info.parameters.stemDiameter.units, "m");
  assert.equal(info.parameters.leafAngle.units, "degrees");
  assert.deepEqual(schema().properties.form.enum, ["woody", "stem", "rosette", "grass", "fern", "succulent", "bulb", "climber", "palm", "cactus", "bamboo"]);
});

test("the CLI generates soft stems and rosettes at centimetre scale", () => {
  const stem = JSON.parse(run(["inspect", "--form", "stem", "--height", "0.3", "--stem-diameter", "0.006", "--branches", "3",
    "--leaves", "5", "--leaf-size", "0.04", "--json"]).stdout);
  assert.equal(stem.ok, true);
  const trunk = stem.result.segments.find(item => item.id === "trunk");
  assert.ok(Math.abs(trunk.radius - 0.003) < 1e-12);
  assert.ok(stem.stats.bounds.max[1] < 0.5, "a 30 cm stem stays under half a metre");
  const rosette = JSON.parse(run(["inspect", "--form", "rosette", "--height", "0.02", "--leaves", "20", "--leaf-size", "0.15",
    "--leaf-angle", "15", "--json"]).stdout);
  assert.equal(rosette.ok, true);
  assert.equal(rosette.stats.leaves, 20);
  assert.ok(rosette.stats.bounds.min[1] > -0.001, "rosette leaves stay above ground");
  assert.ok(rosette.stats.bounds.max[0] < 0.2, "a 15 cm leaf rosette stays under 20 cm");
  const bad = JSON.parse(run(["inspect", "--form", "vine", "--json"]).stdout);
  assert.equal(bad.error.code, "INVALID_PARAMETER");
  assert.equal(bad.error.field, "form");
});

test("herbaceous forms honour the Leaves source and reject sources they cannot use (#43)", () => {
  const leaves = source => JSON.parse(run(["inspect", "--form", "stem", "--height", "0.3", "--branches", "2", "--twigs", "1",
    "--leaves", "3", "--leaf-size", "0.04", ...(source ? ["--leaves-from", source] : []), "--json"]).stdout);
  assert.equal(leaves("trunk").stats.leaves, 3, "trunk only");
  assert.equal(leaves("twigs").stats.leaves, 6, "two twigs");
  assert.equal(leaves("all").stats.leaves, 15, "every shoot");
  assert.equal(leaves().stats.leaves, 15, "soft stems default to every shoot");
  assert.equal(leaves("none").stats.leaves, 0);
  assert.deepEqual(leafSources("rosette"), ["trunk", "all", "none"]);
  assert.equal(project({ form: "rosette" }).graph.leaves, "trunk");
  assert.equal(project({ form: "fern" }).graph.leaves, "branches");
  assert.equal(project({}).graph.leaves, "tips", "trees keep terminal shoots");
  const rosette = JSON.parse(run(["inspect", "--form", "rosette", "--leaves-from", "twigs", "--json"]).stdout);
  assert.equal(rosette.error.field, "graph.leaves");
  assert.deepEqual(rosette.error.allowed, ["trunk", "all", "none"]);
  assert.throws(() => project({ form: "fern", graph: { leaves: "tips" } }), error => error.field === "graph.leaves");
});
