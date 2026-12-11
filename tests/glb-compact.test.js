import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { drawCalls, glb, glbScene } from "../src/glb.js";
import { project } from "../src/project.js";
import { mesh } from "../src/tree.js";

const cli = fileURLToPath(new URL("../apps/cli/main.js", import.meta.url));
function parse(data) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const length = view.getUint32(12, true);
  const gltf = JSON.parse(new TextDecoder().decode(data.subarray(20, 20 + length)));
  const binary = data.subarray(28 + length);
  const read = index => {
    const accessor = gltf.accessors[index], bufferView = gltf.bufferViews[accessor.bufferView];
    const components = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[accessor.type];
    const Kind = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5122: Int16Array, 5120: Int8Array }[accessor.componentType];
    const stride = bufferView.byteStride ?? components * Kind.BYTES_PER_ELEMENT;
    const values = [];
    for (let i = 0; i < accessor.count; i++) {
      const element = new Kind(binary.buffer.slice(binary.byteOffset + bufferView.byteOffset + i * stride,
        binary.byteOffset + bufferView.byteOffset + i * stride + components * Kind.BYTES_PER_ELEMENT));
      values.push([...element]);
    }
    return values;
  };
  return { gltf, read };
}
// Applies a node's translation, rotation (quaternion) and scale to a point.
function apply({ translation = [0, 0, 0], rotation = [0, 0, 0, 1], scale = [1, 1, 1] }, point) {
  const [x, y, z, w] = rotation, v = point.map((value, i) => value * scale[i]);
  const t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])];
  const turned = [v[0] + w * t[0] + y * t[2] - z * t[1], v[1] + w * t[1] + z * t[0] - x * t[2], v[2] + w * t[2] + x * t[1] - y * t[0]];
  return turned.map((value, i) => value + translation[i]);
}

test("quantized GLBs store int16 positions that dequantize back to the mesh", () => {
  const state = project({ branches: 6, leaves: 4 });
  const geometry = mesh(state);
  const plain = glb(state, { meshAtAge: () => geometry });
  const small = glb(state, { meshAtAge: () => geometry, quantize: true });
  assert.ok(small.length < plain.length * 0.85, "smaller: " + small.length + " vs " + plain.length);
  const { gltf, read } = parse(small);
  assert.deepEqual(gltf.extensionsRequired, ["KHR_mesh_quantization"]);
  assert.deepEqual({ ...gltf.nodes[0], extras: undefined }, { name: "Plant", children: [1], extras: undefined });
  assert.ok(gltf.nodes[0].extras.plants3dLod, "LOD hints stay on the Plant node");
  const node = gltf.nodes[1];
  const attributes = gltf.meshes[0].primitives[0].attributes;
  assert.equal(gltf.accessors[attributes.POSITION].componentType, 5122);
  assert.equal(gltf.bufferViews[gltf.accessors[attributes.POSITION].bufferView].byteStride, 8);
  assert.deepEqual([gltf.accessors[attributes.NORMAL].componentType, gltf.accessors[attributes.NORMAL].normalized], [5120, true]);
  const positions = read(attributes.POSITION);
  let worst = 0;
  positions.forEach((point, i) => apply(node, point).forEach((value, axis) => { worst = Math.max(worst, Math.abs(value - geometry.vertices[i][axis])); }));
  assert.ok(worst <= node.scale[0] * 0.51, "within half a step (" + worst + ")");
  const normals = read(attributes.NORMAL);
  assert.ok(normals.every((normal, i) => normal.every((value, axis) => Math.abs(value / 127 - geometry.normals[i][axis]) < 0.01)));
  // Pivots share the positions' quantized space.
  const [pivot] = read(attributes._BRANCH_PIVOT);
  apply(node, pivot).forEach((value, axis) => assert.ok(Math.abs(value - geometry.parts[0].pivot[axis]) < 1e-4));
  assert.throws(() => glb(state, { quantize: true, animation: "wind" }), error => error.field === "quantize");
});

test("GPU-instanced scenes place every tree where plain nodes do", () => {
  const assets = [project({ branches: 4, leaves: 2 }), project({ branches: 3, leaves: 2, seed: 2 })]
    .map((state, i) => ({ name: "tree-" + (i + 1), state, geometry: mesh(state) }));
  const instances = Array.from({ length: 7 }, (_, i) => ({ name: "t" + i, asset: i % 2, position: [i * 3, 0, -i],
    rotation: i * 0.7, scale: 0.8 + i * 0.05 }));
  const worldOf = (scene) => {
    const { gltf, read } = parse(scene);
    const placed = [];
    for (const node of gltf.nodes.slice(1)) {
      const box = node.extensions?.EXT_mesh_gpu_instancing;
      // The mesh's last stored vertex, as written (int16 when quantized).
      const stored = read(gltf.meshes[node.mesh].primitives[0].attributes.POSITION);
      const quantized = stored[stored.length - 1];
      if (box) {
        const [t, r, s] = ["TRANSLATION", "ROTATION", "SCALE"].map(key => read(box.attributes[key]));
        t.forEach((_, k) => placed.push(apply(node, apply({ translation: t[k], rotation: r[k], scale: s[k] }, quantized))));
      } else placed.push(apply(node, quantized));
    }
    return placed.sort((a, b) => a[0] - b[0] || a[2] - b[2]);
  };
  const expected = worldOf(glbScene(assets, instances));
  for (const options of [{ instancing: "gpu" }, { instancing: "gpu", quantize: true }, { quantize: true }]) {
    const scene = glbScene(assets, instances, options);
    const placed = worldOf(scene);
    assert.equal(placed.length, 7);
    placed.forEach((point, k) => point.forEach((value, axis) => assert.ok(Math.abs(value - expected[k][axis]) < 2e-3, JSON.stringify(options))));
  }
  const { gltf } = parse(glbScene(assets, instances, { instancing: "gpu" }));
  assert.deepEqual(gltf.extensionsRequired, ["EXT_mesh_gpu_instancing"]);
  assert.deepEqual(gltf.nodes.slice(1).map(node => node.extras.plants3dInstances), [["t0", "t2", "t4", "t6"], ["t1", "t3", "t5"]]);
  const primitives = asset => asset.geometry.wood.length && asset.geometry.foliage.length ? 2 : 1;
  assert.equal(drawCalls(assets, instances, "gpu"), primitives(assets[0]) + primitives(assets[1]));
  assert.equal(drawCalls(assets, instances), 4 * primitives(assets[0]) + 3 * primitives(assets[1]));
  const unrotated = instances.map(instance => ({ ...instance, rotation: 0, scale: 1 }));
  const simple = parse(glbScene(assets, unrotated, { instancing: "gpu" }));
  for (const node of simple.gltf.nodes.slice(1)) {
    assert.deepEqual(Object.keys(node.extensions.EXT_mesh_gpu_instancing.attributes), ["TRANSLATION"]);
  }
});

test("CLI and forest specs expose quantization and instancing", () => {
  const folder = mkdtempSync(join(tmpdir(), "plants-compact-"));
  try {
    const run = args => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", cwd: folder });
    let result = run(["export", "--branches", "4", "--quantize", "--output", "q.glb", "--json"]);
    assert.equal(result.status, 0, result.stderr);
    const exported = JSON.parse(result.stdout);
    assert.equal(exported.error?.field ?? null, null);
    const file = readFileSync(join(folder, "q.glb"));
    const primitives = parse(file).gltf.meshes[0].primitives.length;
    assert.deepEqual([exported.outputs[0].drawCalls, exported.outputs[0].bytes], [primitives, file.length]);
    result = run(["export", "--quantize", "--format", "obj", "--output", "q.obj", "--json"]);
    assert.equal(JSON.parse(result.stdout).error.field, "quantize");
    writeFileSync(join(folder, "forest.json"), JSON.stringify({ name: "small", forest: { count: 6, area: [20, 20], spacing: 2,
      lod: 2, species: [{ preset: "silver-birch", variants: 2 }] }, assets: "assets/{asset}.glb", placements: "p.json",
      scene: "scene.glb", instancing: "gpu", quantize: true }));
    result = run(["generate", "--spec", "forest.json", "--json"]);
    assert.equal(result.status, 0, result.stdout);
    const outputs = JSON.parse(result.stdout).jobs[0].outputs;
    const scene = outputs.find(output => output.path.endsWith("scene.glb"));
    assert.deepEqual([scene.instancing, scene.quantize], ["gpu", true]);
    assert.ok(scene.drawCalls >= 1 && scene.drawCalls <= 4 && scene.bytes > 0);
    assert.ok(outputs.filter(output => output.asset).every(output => output.drawCalls > 0 && output.bytes > 0));
    writeFileSync(join(folder, "bad.json"), JSON.stringify({ forest: { species: [{ preset: "silver-birch" }] }, placements: "p.json",
      instancing: "fast" }));
    assert.equal(JSON.parse(run(["generate", "--spec", "bad.json", "--json"]).stdout).error.field, "instancing");
    assert.ok(readFileSync(join(folder, "scene.glb")).length > 0);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
