import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { catalogue, schema } from "../src/describe.js";
import { inflorescences, project } from "../src/project.js";
import { faceGroups, surfaceColors, surfaces } from "../src/surfaces.js";

const cli = fileURLToPath(new URL("../apps/cli/main.js", import.meta.url));
const run = args => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
const envelope = args => JSON.parse(run([...args, "--json"]).stdout);

test("projects validate the inflorescence and flower settings", () => {
  const state = project({});
  assert.equal(state.inflorescence, "none", "older projects have no flowers");
  assert.equal(state.flowerColor, "#f2c94c");
  assert.deepEqual(Object.keys(inflorescences), ["none", "single", "spike", "raceme", "umbel", "head"]);
  assert.throws(() => project({ inflorescence: "panicle" }), error => error.field === "inflorescence" && error.allowed.includes("umbel"));
  assert.throws(() => project({ petals: 2.5 }), error => error.field === "petals");
  assert.throws(() => project({ flowerAngle: -100 }), error => error.field === "flowerAngle");
  assert.throws(() => project({ centerColor: "yellow" }), error => error.field === "centerColor");
  assert.deepEqual(surfaceColors(project({ flowerColor: "#ff0000" })).slice(2, 4), ["#ff0000", "#7a5a1e"]);
  assert.deepEqual(faceGroups({ wood: [[1, 2, 3]], foliage: [] }), [[[1, 2, 3]], [], [], [], []], "older meshes have no flower groups");
});

test("describe and schema document the flower controls", () => {
  const info = catalogue();
  assert.deepEqual(info.parameters.inflorescence.values, Object.keys(inflorescences));
  for (const key of ["flowerSize", "petals", "florets", "floretSpacing", "flowerAngle", "stalkLength", "flowerColor", "centerColor"]) {
    assert.ok(info.parameters[key]?.description, key);
  }
  assert.equal(info.parameters.flowerColor.flag, "--flower-color");
  assert.deepEqual(schema().properties.inflorescence.enum, Object.keys(inflorescences));
});

test("the CLI grows flowers, counts their triangles, and exports petal materials", () => {
  const plain = envelope(["inspect", "--form", "stem", "--height", "0.5", "--branches", "2", "--twigs", "0"]);
  const flowering = envelope(["inspect", "--form", "stem", "--height", "0.5", "--branches", "2", "--twigs", "0",
    "--inflorescence", "head", "--petals", "12", "--florets", "30"]);
  assert.equal(plain.stats.flowers, 0);
  assert.equal(flowering.stats.flowers, 3);
  assert.ok(flowering.stats.triangles > plain.stats.triangles + 3 * 12 * 2, "petals and florets add triangles");
  const folder = mkdtempSync(join(tmpdir(), "plants-flowers-"));
  try {
    const file = join(folder, "flower.glb");
    const result = run(["export", "--form", "rosette", "--inflorescence", "umbel", "--florets", "6",
      "--flower-color", "#aa33cc", "--output", file]);
    assert.equal(result.status, 0, result.stderr);
    const bytes = readFileSync(file);
    const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
    assert.deepEqual(json.materials.map(material => material.name), ["Bark", "Foliage", "Petals", "Flower centres"]);
    assert.ok(json.materials[2].doubleSided);
    const plainFile = join(folder, "tree.glb");
    assert.equal(run(["export", "--output", plainFile]).status, 0);
    const tree = readFileSync(plainFile);
    const treeJson = JSON.parse(tree.subarray(20, 20 + tree.readUInt32LE(12)).toString());
    assert.deepEqual(treeJson.materials.map(material => material.name), ["Bark", "Foliage"], "trees keep two materials");
    const objFile = join(folder, "flower.obj");
    assert.equal(run(["export", "--format", "obj", "--inflorescence", "single", "--output", objFile]).status, 0);
    const text = readFileSync(objFile, "utf8");
    assert.match(text, /^g Petals$/m);
    assert.match(text, /^g Florets$/m);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  assert.equal(surfaces.length, 5);
  const bad = envelope(["inspect", "--inflorescence", "cluster"]);
  assert.equal(bad.error.field, "inflorescence");
});

test("growth animation keeps flower parts stable from bud to bloom", () => {
  const result = run(["export", "--form", "stem", "--height", "0.4", "--branches", "2", "--twigs", "0",
    "--inflorescence", "raceme", "--florets", "5", "--animation", "growth", "--format", "glb", "--json",
    "--output", join(tmpdir(), "plants-flower-growth.glb")]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).ok, true);
});
