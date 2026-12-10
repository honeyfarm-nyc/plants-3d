import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { catalogue, schema } from "../src/describe.js";
import { fruitKinds, leafShapes, phyllotaxes, project } from "../src/project.js";
import { mtl, obj } from "../src/tree.js";

const cli = fileURLToPath(new URL("../apps/cli/main.js", import.meta.url));
const run = args => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
const envelope = args => JSON.parse(run([...args, "--json"]).stdout);

test("projects default to classic card leaves and validate leaf, arrangement, and fruit settings", () => {
  const state = project({});
  assert.equal(state.leafShape, "card");
  assert.equal(state.phyllotaxis, "spiral");
  assert.equal(state.fruit, "none");
  assert.deepEqual(state.leafProfile, []);
  assert.ok(Object.keys(leafShapes).includes("lobed") && Object.keys(phyllotaxes).includes("opposite") && Object.keys(fruitKinds).includes("cone"));
  assert.deepEqual(project({ leafProfile: [0, 0.5, 1, 0] }).leafProfile, [0, 0.5, 1, 0]);
  for (const [data, field] of [[{ leafShape: "spoon" }, "leafShape"], [{ phyllotaxis: "random" }, "phyllotaxis"],
    [{ fruit: "melon" }, "fruit"], [{ leafProfile: [0.5] }, "leafProfile"], [{ leafProfile: [0, 2] }, "leafProfile"],
    [{ leafProfile: "wide" }, "leafProfile"], [{ clusters: 0 }, "clusters"], [{ leafDroop: 2 }, "leafDroop"]]) {
    assert.throws(() => project(data), error => error.field === field, field);
  }
});

test("describe and schema list the leaf and fruit controls", () => {
  const info = catalogue();
  assert.deepEqual(info.parameters.leafShape.values, Object.keys(leafShapes));
  assert.deepEqual(info.parameters.phyllotaxis.values, Object.keys(phyllotaxes));
  assert.deepEqual(info.parameters.fruit.values, Object.keys(fruitKinds));
  assert.equal(info.parameters.leafProfile.flag, "--leaf-profile");
  for (const key of ["petiole", "leafDroop", "leafFold", "serration", "clusters", "fruitSize", "fruitCount", "fruitColor"]) {
    assert.ok(info.parameters[key]?.description, key);
  }
  assert.equal(schema().properties.leafProfile.type, "array");
});

test("the CLI builds shaped leaves, fruit, and clusters", () => {
  const card = envelope(["inspect", "--branches", "3", "--twigs", "1"]);
  const shaped = envelope(["inspect", "--branches", "3", "--twigs", "1", "--leaf-shape", "ovate", "--petiole", "0.2"]);
  assert.equal(shaped.stats.leaves, card.stats.leaves, "the shape keeps leaf counts");
  assert.ok(shaped.stats.triangles > card.stats.triangles, "shaped blades add triangles");
  const custom = envelope(["inspect", "--branches", "2", "--leaf-profile", "0.2,1,0.4,0"]);
  assert.deepEqual(custom.result.project.leafProfile, [0.2, 1, 0.4, 0]);
  assert.equal(envelope(["inspect", "--leaf-profile", "0.2,,1"]).error.field, "leafProfile");
  const fruit = envelope(["inspect", "--branches", "3", "--twigs", "0", "--twigs-from", "none", "--fruit", "round",
    "--fruit-count", "2", "--clusters", "2"]);
  assert.equal(fruit.stats.fruit, 3 * 2 * 2);
});

test("OBJ exports keep material assignments through an MTL library", () => {
  const state = project({ fruit: "round", inflorescence: "single", barkColor: "#336699" });
  const triangle = [[1, 2, 3]];
  const geometry = { vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], uv: [[0, 0], [1, 0], [0, 1]], normals: [[0, 0, 1], [0, 0, 1], [0, 0, 1]],
    wood: triangle, foliage: triangle, petals: triangle, florets: triangle, fruit: triangle };
  const text = obj(state, geometry, { materials: "plant.mtl" });
  assert.match(text, /^mtllib plant\.mtl$/m);
  for (const group of ["Wood", "Foliage", "Petals", "Florets", "Fruit"]) assert.match(text, new RegExp(`^g ${group}\\nusemtl ${group}$`, "m"));
  const library = mtl(state);
  assert.match(library, /^newmtl Wood\nKd 0\.2000 0\.4000 0\.6000$/m);
  assert.match(library, /^newmtl Fruit$/m);
  const folder = mkdtempSync(join(tmpdir(), "plants-mtl-"));
  try {
    const result = envelope(["export", "--fruit", "cone", "--output", join(folder, "pine.obj")]);
    assert.deepEqual(result.outputs.map(output => output.format), ["obj", "mtl"]);
    assert.match(readFileSync(join(folder, "pine.obj"), "utf8"), /^mtllib pine\.mtl$/m);
    assert.match(readFileSync(join(folder, "pine.mtl"), "utf8"), /^newmtl Fruit$/m);
    const glb = join(folder, "apple.glb");
    assert.equal(run(["export", "--fruit", "round", "--output", glb]).status, 0);
    const bytes = readFileSync(glb);
    const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
    assert.deepEqual(json.materials.map(material => material.name), ["Bark", "Foliage", "Fruit"]);
    const primitiveMaterials = json.meshes[0].primitives.map(primitive => json.materials[primitive.material].name);
    assert.deepEqual(primitiveMaterials, ["Bark", "Foliage", "Fruit"], "each primitive keeps its own material");
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  const stdout = run(["export", "--format", "obj"]).stdout;
  assert.doesNotMatch(stdout, /^mtllib/m, "stdout OBJ has no library to reference");
  assert.match(stdout, /^usemtl Wood$/m);
});
