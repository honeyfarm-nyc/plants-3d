// One representative preset per growth form: plausible real-world scale, valid geometry, and deterministic exports.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { forms, presets, project } from "../src/project.js";

const cli = fileURLToPath(new URL("../apps/cli/main.js", import.meta.url));
const run = args => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", maxBuffer: 1 << 28 });

// [preset, expected height range (m), maximum half-width (m)]
const examples = {
  woody: ["silver-birch", [8, 16], 8],
  stem: ["sweet-basil", [0.25, 0.6], 0.4],
  rosette: ["hosta", [0.03, 0.4], 0.5],
  grass: ["feather-reed-grass", [0.8, 1.8], 0.6],
  fern: ["lady-fern", [0.2, 0.9], 1],
  succulent: ["echeveria", [0.02, 0.15], 0.15],
  bulb: ["garden-tulip", [0.3, 0.6], 0.3],
  climber: ["scarlet-runner-bean", [1.6, 2.6], 0.6],
  palm: ["coconut-palm", [9, 12], 4],
  cactus: ["saguaro", [6.5, 7.5], 2],
  bamboo: ["golden-bamboo", [5, 8], 4]
};

test("every growth form has a representative preset", () => {
  assert.deepEqual(Object.keys(examples), Object.keys(forms));
  for (const [form, [id]] of Object.entries(examples)) assert.equal(project(presets[id].settings).form, form, id);
  assert.equal(project(presets["common-ivy"].settings).form, "climber");
});

for (const [form, [id, [low, high], reach]] of Object.entries(examples)) {
  test(form + " (" + id + ") exports at real-world scale with valid, deterministic geometry", () => {
    const folder = mkdtempSync(join(tmpdir(), "plants-form-"));
    try {
      // Same file names in two folders, so the OBJ's mtllib line matches too.
      const paths = ["a/plant.obj", "b/plant.obj", "a/plant.glb", "b/plant.glb"].map(name => join(folder, name));
      for (const sub of ["a", "b"]) mkdirSync(join(folder, sub));
      for (const path of paths) {
        const result = run(["export", "--preset", id, "--output", path, "--json"]);
        assert.equal(result.status, 0, result.stdout + result.stderr);
      }
      assert.deepEqual(readFileSync(paths[0]), readFileSync(paths[1]), "OBJ is deterministic");
      assert.deepEqual(readFileSync(join(folder, "a/plant.mtl")), readFileSync(join(folder, "b/plant.mtl")), "MTL is deterministic");
      assert.deepEqual(readFileSync(paths[2]), readFileSync(paths[3]), "GLB is deterministic");

      const text = readFileSync(paths[0], "utf8");
      const vertices = [...text.matchAll(/^v (\S+) (\S+) (\S+)$/gm)].map(match => match.slice(1, 4).map(Number));
      const normals = [...text.matchAll(/^vn (\S+) (\S+) (\S+)$/gm)].map(match => match.slice(1, 4).map(Number));
      const faces = [...text.matchAll(/^f (.+)$/gm)].map(match => match[1].split(" ").map(entry => Number(entry.split("/")[0])));
      assert.ok(vertices.length > 0 && faces.length > 0);
      assert.ok(vertices.flat().every(Number.isFinite) && normals.flat().every(Number.isFinite), "finite positions and normals");
      assert.ok(normals.every(n => Math.abs(Math.hypot(...n) - 1) < 1e-6), "unit normals");
      assert.ok(faces.every(face => face.length >= 3 && face.every(i => Number.isInteger(i) && i >= 1 && i <= vertices.length)),
        "faces reference real vertices");
      const top = Math.max(...vertices.map(v => v[1]));
      const bottom = Math.min(...vertices.map(v => v[1]));
      const spread = Math.max(...vertices.map(v => Math.hypot(v[0], v[2])));
      assert.ok(top >= low && top <= high, id + " height " + top.toFixed(3) + " m");
      assert.ok(spread <= reach, id + " spread " + spread.toFixed(3) + " m");
      // Bulbs sit just below ground; a curved trunk's base ring can tilt slightly below it (about 1% of height).
      const ground = form === "bulb" ? -0.06 : -(0.005 + 0.01 * top);
      assert.ok(bottom >= ground, id + " stays at ground level (" + bottom.toFixed(3) + " m)");

      const glb = readFileSync(paths[2]);
      assert.equal(glb.readUInt32LE(0), 0x46546c67, "glTF magic");
      assert.equal(glb.readUInt32LE(8), glb.length, "GLB length");
      const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
      assert.ok(json.meshes[0].primitives.every(primitive => json.materials[primitive.material]));
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
}
