import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { billboardGlb, glb } from "../src/glb.js";
import { applyPreset, project } from "../src/project.js";
import { billboardAtlas } from "../src/render.js";
import { mesh } from "../src/tree.js";

const cli = fileURLToPath(new URL("../apps/cli/main.js", import.meta.url));
const run = args => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", maxBuffer: 1 << 28 });

// Parses a GLB: its JSON and a reader for float/uint accessors.
function parse(bytes) {
  const jsonLength = bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString());
  const binary = 20 + jsonLength + 8;
  const read = index => {
    const accessor = gltf.accessors[index];
    const view = gltf.bufferViews[accessor.bufferView];
    const size = { SCALAR: 1, VEC2: 2, VEC3: 3 }[accessor.type];
    const Type = accessor.componentType === 5125 ? Uint32Array : Float32Array;
    return new Type(bytes.buffer.slice(bytes.byteOffset + binary + view.byteOffset, bytes.byteOffset + binary + view.byteOffset + accessor.count * size * 4));
  };
  return { gltf, read };
}

test("billboards keep the crown silhouette on crossed, alpha-masked quads", () => {
  const state = project(applyPreset({}, "apple-tree"));
  const geometry = mesh(state);
  const atlas = billboardAtlas(state, geometry, { planes: 4, size: 128 });
  assert.equal(atlas.width, 4 * 128);
  assert.deepEqual(atlas.cells.map(cell => cell.yaw), [0, Math.PI / 4, Math.PI / 2, 3 * Math.PI / 4]);
  // In the front cell (yaw 0, screen x = world x), opaque texels span the plant's projected width and height.
  const columns = [], rows = [];
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    if (atlas.pixels[(y * atlas.width + x) * 4 + 3] > 0) { columns.push(x); rows.push(y); }
  }
  const pixel = value => (value / atlas.extent + 0.5) * 128;
  const xs = geometry.vertices.map(v => v[0]);
  assert.ok(Math.abs(Math.min(...columns) - pixel(Math.min(...xs))) <= 3, "left edge of the crown");
  assert.ok(Math.abs(Math.max(...columns) + 1 - pixel(Math.max(...xs))) <= 3, "right edge of the crown");
  const topRow = (1 - (atlas.top - atlas.bottom) / atlas.extent) * 128;
  assert.ok(Math.abs(Math.min(...rows) - topRow) <= 3, "top of the crown");
  assert.ok(Math.max(...rows) >= 125, "the trunk reaches the ground");
  assert.ok(atlas.extent >= 2 * atlas.radius && atlas.extent >= atlas.top - atlas.bottom);
  const empty = (2 * 128 + 2) * 4;
  assert.equal(atlas.pixels[empty + 3], 0, "outside the plant is transparent");

  const { gltf, read } = parse(Buffer.from(billboardGlb(state, atlas)));
  assert.equal(gltf.meshes.length, 1);
  assert.equal(read(gltf.meshes[0].primitives[0].indices).length, 4 * 6, "two triangles per plane");
  assert.deepEqual([gltf.materials[0].alphaMode, gltf.materials[0].doubleSided], ["MASK", true]);
  const position = gltf.accessors[gltf.meshes[0].primitives[0].attributes.POSITION];
  assert.ok(Math.abs(position.max[1] - position.min[1] - atlas.extent) < 1e-4, "quads are extent tall");
  assert.ok(Math.abs(position.min[1] - atlas.bottom) < 1e-4);
  assert.equal(gltf.meshes[0].extras.plants3dBillboard.planes, 4);
  assert.equal(gltf.images.length, 1);
});

test("GLBs carry engine-ready wind pivots, weights, levels, and phases, optionally in UV channels", () => {
  const state = project({ branches: 3, twigs: 1, leaves: 2, inflorescence: "single" });
  const geometry = mesh(state);
  const { gltf, read } = parse(Buffer.from(glb(state)));
  const attributes = gltf.meshes[0].primitives[0].attributes;
  for (const name of ["_BRANCH_PIVOT", "_WIND_WEIGHT", "_BRANCH_LEVEL", "_WIND_PHASE"]) assert.ok(name in attributes, name);
  // Every custom attribute is VEC3 (Blender 4.2-5.1 fail on mixed widths); the per-part scalars live in x.
  for (const name of ["_BRANCH_PIVOT", "_WIND_WEIGHT", "_BRANCH_LEVEL", "_WIND_PHASE"]) {
    assert.equal(gltf.accessors[attributes[name]].type, "VEC3", name);
  }
  const x = (values, name) => {
    assert.ok(values.every((value, i) => i % 3 === 0 || value === 0), name + " pads y and z with 0");
    return Float32Array.from(values.filter((_, i) => i % 3 === 0));
  };
  const levels = x(read(attributes._BRANCH_LEVEL), "level"), phases = x(read(attributes._WIND_PHASE), "phase");
  const pivots = read(attributes._BRANCH_PIVOT);
  assert.equal(levels.length, geometry.vertices.length);
  const level = id => levels[geometry.parts.find(part => part.id === id).first];
  assert.deepEqual([level("trunk"), level("branch-1"), level("branch-1/twig-1"), level("branch-1/twig-1/leaf-0")], [0, 1, 2, 3]);
  assert.equal(level("branch-1/twig-1/flower"), 3);
  assert.ok(phases.every(phase => phase >= 0 && phase < 1));
  const leaf = geometry.parts.find(part => part.id === "branch-2/twig-1/leaf-0");
  assert.equal(new Set(phases.subarray(leaf.first, leaf.first + leaf.count)).size, 1, "a part shares one phase");
  assert.notEqual(phases[leaf.first], phases[geometry.parts.find(part => part.id === "branch-2/twig-1/leaf-1").first]);
  const wind = gltf.meshes[0].extras.plants3dWind;
  assert.equal(wind.version, 2);
  assert.equal(wind.maxLevel, 3);
  assert.equal(gltf.meshes[0].primitives[0].attributes.TEXCOORD_1, undefined, "UV packing is opt-in");

  const packed = parse(Buffer.from(glb(state, { windData: "uv" })));
  const uv = packed.gltf.meshes[0].primitives[0].attributes;
  const [weightPhase, pivotXY, pivotZLevel] = [uv.TEXCOORD_1, uv.TEXCOORD_2, uv.TEXCOORD_3].map(packed.read);
  const weights = x(read(attributes._WIND_WEIGHT), "weight");
  for (const i of [0, Math.floor(levels.length / 2), levels.length - 1]) {
    assert.deepEqual([weightPhase[i * 2], weightPhase[i * 2 + 1]], [weights[i], phases[i]]);
    assert.deepEqual([pivotXY[i * 2], pivotXY[i * 2 + 1], pivotZLevel[i * 2]], [pivots[i * 3], pivots[i * 3 + 1], pivots[i * 3 + 2]]);
    assert.equal(pivotZLevel[i * 2 + 1], levels[i]);
  }
  assert.ok(packed.gltf.meshes[0].extras.plants3dWind.uv);
});

test("the CLI and specs export billboards and packed wind data, and reject invalid combinations", () => {
  const folder = mkdtempSync(join(tmpdir(), "plants-billboard-"));
  try {
    const far = JSON.parse(run(["export", "--preset", "boxwood", "--billboard", "--billboard-planes", "2", "--billboard-size", "64",
      "--output", join(folder, "far.glb"), "--json"]).stdout);
    assert.equal(far.ok, true);
    assert.deepEqual([far.stats.billboard.planes, far.stats.billboard.triangles], [2, 4]);
    const spec = join(folder, "spec.json");
    writeFileSync(spec, JSON.stringify({ preset: "boxwood", project: { lod: 2 }, outputs: [
      { path: "near.glb", windData: "uv" }, { path: "far.glb", billboard: { planes: 3, size: 64 } }] }));
    const result = JSON.parse(spawnSync(process.execPath, [cli, "generate", "--spec", spec, "--json"], { encoding: "utf8" }).stdout);
    assert.equal(result.ok, true);
    assert.equal(result.jobs[0].outputs[0].windData, "uv");
    assert.deepEqual([result.jobs[0].outputs[1].billboard.planes, result.jobs[0].outputs[1].triangles], [3, 6]);
    const near = parse(readFileSync(join(folder, "near.glb")));
    assert.ok("TEXCOORD_3" in near.gltf.meshes[0].primitives[0].attributes);
    for (const [args, field] of [[["--billboard", "--format", "obj"], "billboard"], [["--wind-data", "colors", "--format", "glb"], "windData"],
      [["--billboard", "--billboard-planes", "9", "--format", "glb"], "billboard.planes"]]) {
      const failed = JSON.parse(run(["export", ...args, "--output", join(folder, "x.glb"), "--json"]).stdout);
      assert.equal(failed.error.field, field, args.join(" "));
    }
    writeFileSync(spec, JSON.stringify({ outputs: [{ path: "x.obj", billboard: true }] }));
    const bad = JSON.parse(spawnSync(process.execPath, [cli, "generate", "--spec", spec, "--json"], { encoding: "utf8" }).stdout);
    assert.equal(bad.error.field, "outputs.0.billboard");
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
