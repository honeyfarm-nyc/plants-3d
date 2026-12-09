import assert from "node:assert/strict";
import { test } from "node:test";
import { glb } from "../packages/core/glb.js";
import { presets, project } from "../packages/core/project.js";
import { centerline, grow, mesh } from "../packages/core/tree.js";

function unpack(bytes) {
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assert.equal(header.getUint32(0, true), 0x46546c67);
  assert.equal(header.getUint32(4, true), 2);
  assert.equal(header.getUint32(8, true), bytes.length);
  const jsonEnd = 20 + header.getUint32(12, true);
  assert.equal(header.getUint32(16, true), 0x4e4f534a);
  const document = JSON.parse(new TextDecoder().decode(bytes.subarray(20, jsonEnd)));
  assert.equal(header.getUint32(jsonEnd + 4, true), 0x004e4942);
  assert.equal(document.buffers[0].byteLength, header.getUint32(jsonEnd, true));
  function values(index) {
    const accessor = document.accessors[index];
    const view = document.bufferViews[accessor.bufferView];
    const read = accessor.componentType === 5125 ? "getUint32" : "getFloat32";
    return Array.from({ length: view.byteLength / 4 }, (_, i) =>
      header[read](jsonEnd + 8 + view.byteOffset + i * 4, true));
  }
  return { document, values };
}

test("curved branches retain endpoints and attach twigs to the centerline", () => {
  const tree = grow({ curvature: 0.22 });
  const branch = tree.segments.find(item => item.id === "branch-1");
  const twig = tree.segments.find(item => item.id === "branch-1/twig-1");
  assert.deepEqual(centerline(branch, 0), branch.start);
  assert.deepEqual(centerline(branch, 1).map(n => n.toFixed(10)), branch.end.map(n => n.toFixed(10)));
  assert.deepEqual(twig.start, centerline(branch, 0.38));
  assert.ok(Math.hypot(...branch.bend) > 0);
  const surface = mesh({});
  assert.equal(surface.uv.length, surface.vertices.length);
  assert.equal(surface.normals.length, surface.vertices.length);
  assert.ok(surface.normals.every(normal => Math.abs(Math.hypot(...normal) - 1) < 1e-10));
});

test("multiple scene volumes affect position and direction of growth", () => {
  const p = { branches: 12, twigs: 0, curvature: 0 };
  const clear = grow(p);
  const volumes = [
    { kind: "obstacle", min: [0.55, 0, -10], max: [1, 12, 10] },
    { kind: "shade", min: [-2.5, 0, -10], max: [-0.3, 12, 10], strength: 1 }
  ];
  const affected = grow({ ...p, volumes });
  assert.ok(affected.segments.slice(1).every(branch => branch.end[0] < 0.55));
  assert.ok(Math.min(...affected.segments.map(item => item.end[0])) >
    Math.min(...clear.segments.map(item => item.end[0])));
  assert.throws(() => project({ volumes: [{ kind: "shade", min: [0, 0, 0], max: [0, 1, 1] }] }));
});

test("GLB includes indexed geometry, UVs, materials, and wind attributes", () => {
  const state = project({ ...presets["silver-birch"].settings, lod: 1 });
  const { document, values } = unpack(glb(state));
  const primitives = document.meshes[0].primitives;
  assert.deepEqual(document.materials.map(item => item.name), ["Bark", "Foliage"]);
  assert.equal(primitives.length, 2);
  for (const primitive of primitives) {
    const count = document.accessors[primitive.attributes.POSITION].count;
    assert.equal(count, mesh(state).vertices.length);
    assert.equal(values(primitive.attributes.TEXCOORD_0).length, count * 2);
    assert.equal(values(primitive.attributes.NORMAL).length, count * 3);
    assert.equal(values(primitive.attributes._BRANCH_PIVOT).length, count * 3);
    assert.ok(values(primitive.attributes._WIND_WEIGHT).every(weight => weight >= 0 && weight <= 1));
    assert.ok(values(primitive.indices).every(index => index < count));
  }
});

test("GLB growth and wind use valid morph weight keyframes", () => {
  for (const mode of ["growth", "wind"]) {
    const { document, values } = unpack(glb({ branches: 5, leaves: 2 }, { animation: mode }));
    const animation = document.animations[0];
    const targets = document.meshes[0].primitives[0].targets;
    assert.equal(animation.channels[0].target.path, "weights");
    const keyTimes = values(animation.samplers[0].input);
    const keyWeights = values(animation.samplers[0].output);
    assert.equal(keyWeights.length, keyTimes.length * targets.length);
    assert.ok(targets.some(target => values(target.POSITION).some(delta => delta !== 0)));
    assert.ok(targets.every(target => values(target.POSITION).every(Number.isFinite)));
  }
});
