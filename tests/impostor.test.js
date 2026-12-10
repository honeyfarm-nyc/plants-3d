import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { applyPreset, project } from "../src/project.js";
import { mesh } from "../src/tree.js";
import { impostorAtlas, octahedralDirection } from "../src/render.js";
import { glb, impostorGlb, lodScreenSizes } from "../src/glb.js";
import { expandSpec } from "../apps/cli/spec.js";

const run = promisify(execFile);
const cli = fileURLToPath(new URL("../apps/cli/main.js", import.meta.url));
const json = bytes => JSON.parse(Buffer.from(bytes).subarray(20, 20 + Buffer.from(bytes).readUInt32LE(12)).toString("utf8"));

test("octahedral directions are unit vectors on the expected hemisphere", () => {
  assert.deepEqual(octahedralDirection(0, 0, true), [0, 1, 0]);
  for (const [u, v] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) assert.ok(Math.abs(octahedralDirection(u, v, true)[1]) < 1e-12, "hemi corners lie on the horizon");
  assert.ok(octahedralDirection(1, 1, false)[1] < 0, "full octahedral corners look from below");
  for (let i = 0; i < 50; i++) {
    const [u, v] = [Math.sin(i) , Math.cos(i * 1.7)];
    const d = octahedralDirection(u, v, true);
    assert.ok(Math.abs(Math.hypot(...d) - 1) < 1e-12 && d[1] >= -1e-12);
  }
});

test("impostor atlases are deterministic and the top cell sees the crown from above", () => {
  const state = project({ ...applyPreset({}, "sugar-maple"), textures: "procedural" });
  const geometry = mesh(state);
  const a = impostorAtlas(state, geometry, { frames: 4, size: 32 });
  const b = impostorAtlas(state, geometry, { frames: 4, size: 32 });
  assert.deepEqual(a.albedo, b.albedo);
  assert.equal(a.width, 128);
  assert.equal(a.directions.length, 16);
  // Covered texels have a normal and depth, empty ones none.
  let covered = 0;
  for (let i = 0; i < a.width * a.height; i++) {
    const hit = a.normal[i * 4 + 3] === 255;
    assert.equal(hit, a.depth[i * 4] > 0);
    covered += hit;
  }
  assert.ok(covered > 500);
  // Seen from above (centre cells), most normals of the crown point up; from the horizon (corner cells) they do not.
  const upward = (i, j) => {
    let up = 0, all = 0;
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const o = ((j * 32 + y) * a.width + i * 32 + x) * 4;
      if (a.normal[o + 3] !== 255) continue;
      all++;
      up += a.normal[o + 1] / 255 * 2 - 1;
    }
    return up / all;
  };
  assert.ok(upward(1, 1) > upward(0, 0) + 0.1);
  assert.throws(() => impostorAtlas(state, geometry, { frames: 40 }), error => error.field === "impostor.frames");
});

test("impostor and plant GLBs carry their layout and LOD hints", () => {
  const state = project({ ...applyPreset({}, "silver-birch"), textures: "procedural" });
  const geometry = mesh(state);
  const atlas = impostorAtlas(state, geometry, { frames: 3, size: 16, hemi: false });
  const data = json(impostorGlb(state, atlas, { geometry }));
  const layout = data.meshes[0].extras.plants3dImpostor;
  assert.equal(layout.layout, "octahedral");
  assert.equal(layout.frames, 3);
  assert.equal(data.images.length, 3);
  assert.equal(data.accessors[data.meshes[0].primitives[0].indices].count, 6);
  const lod = json(glb(state)).nodes[0].extras.plants3dLod;
  assert.deepEqual(lod.switchBelowScreenSize, lodScreenSizes);
  assert.ok(lod.boundingSphere.radius > 1);
  assert.equal(lod.crossfade.mode, "dither");
});

test("the CLI and specs export impostors", async () => {
  const dir = await mkdtemp(join(tmpdir(), "impostor-"));
  const path = join(dir, "far.glb");
  const { stdout } = await run(process.execPath, [cli, "export", "--preset", "boxwood", "--impostor", "--impostor-frames", "4",
    "--impostor-size", "32", "--output", path, "--json"], { maxBuffer: 1 << 26 });
  const result = JSON.parse(stdout);
  assert.equal(result.stats.impostor.layout, "hemi-octahedral");
  assert.equal(json(await readFile(path)).meshes[0].extras.plants3dImpostor.frames, 4);
  const failure = await run(process.execPath, [cli, "export", "--impostor", "--billboard", "--output", path, "--json"]).catch(error => error);
  assert.equal(JSON.parse(failure.stdout).error.field, "impostor");
  const [job] = expandSpec({ name: "far", outputs: [{ path: "far.glb", impostor: { frames: 6 } }] }, dir);
  assert.deepEqual(job.outputs[0].impostor, { frames: 6 });
  assert.throws(() => expandSpec({ name: "far", outputs: [{ path: "far.obj", impostor: true }] }, dir), error => error.field.endsWith("outputs.0.impostor"));
});
