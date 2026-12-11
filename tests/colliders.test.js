import assert from "node:assert/strict";
import { test } from "node:test";
import { glb } from "../src/glb.js";
import { project } from "../src/project.js";
import { usda } from "../src/usd.js";

const document = data => JSON.parse(new TextDecoder().decode(data.subarray(20, 20 + new DataView(data.buffer, data.byteOffset).getUint32(12, true))));
// A tilted capsule from (0, 0, 0) to (1, 2, 2), radius 0.25, as the engine reports them.
const geometry = {
  vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], normals: [[0, 0, 1], [0, 0, 1], [0, 0, 1]], uv: [[0, 0], [1, 0], [0, 1]],
  wood: [[1, 2, 3]], foliage: [], parts: [{ id: "trunk", parent: null, first: 0, count: 3, pivot: [0, 0, 0] }],
  colliders: [{ id: "trunk#1", start: [0, 0, 0], end: [1, 2, 2], radius: 0.25 }]
};
const rotate = ([x, y, z, w], [vx, vy, vz]) => {
  const t = [2 * (y * vz - z * vy), 2 * (z * vx - x * vz), 2 * (x * vy - y * vx)];
  return [vx + w * t[0] + y * t[2] - z * t[1], vy + w * t[1] + z * t[0] - x * t[2], vz + w * t[2] + x * t[1] - y * t[0]];
};

test("colliders validate and default to none", () => {
  assert.deepEqual([project({}).colliders, project({}).colliderMin], [0, 0.25]);
  assert.throws(() => project({ colliders: 65 }), error => error.field === "colliders");
  assert.throws(() => project({ colliderMin: 0 }), error => error.field === "colliderMin");
});

test("GLB writes static physics capsules aligned with the wood", () => {
  const doc = document(glb({ colliders: 4 }, { meshAtAge: () => geometry }));
  assert.deepEqual(doc.extensionsUsed, ["KHR_implicit_shapes", "KHR_physics_rigid_bodies"]);
  assert.equal(doc.extensionsRequired, undefined);
  const [shape] = doc.extensions.KHR_implicit_shapes.shapes;
  assert.deepEqual(shape, { type: "capsule", capsule: { height: 3, radiusTop: 0.25, radiusBottom: 0.25 } });
  const node = doc.nodes[doc.nodes[0].children[0]];
  assert.equal(node.name, "Collider trunk#1");
  assert.deepEqual(node.extras, { segment: "trunk" });
  assert.deepEqual(node.extensions.KHR_physics_rigid_bodies, { collider: { geometry: { shape: 0 } } });
  assert.deepEqual(node.translation, [0.5, 1, 1]);
  // The capsule's +Y axis points from start to end.
  rotate(node.rotation, [0, 1, 0]).forEach((value, i) => assert.ok(Math.abs(value - [1, 2, 2][i] / 3) < 1e-9));
  assert.equal(doc.nodes[0].extras.plants3dColliders.length, 1);
  assert.equal(document(glb({}, { meshAtAge: () => ({ ...geometry, colliders: undefined }) })).extensionsUsed, undefined,
    "exports without colliders are unchanged");
});

test("USD writes UsdPhysics capsules as guides", () => {
  const text = usda(project({}), geometry, { name: "Tree" });
  assert.match(text, /def Scope "Colliders"\n    \{\n        def Capsule "Collider_1" \(\n            prepend apiSchemas = \["PhysicsCollisionAPI"\]/);
  assert.match(text, /double height = 3\n            double radius = 0\.25\n            uniform token purpose = "guide"/);
  assert.match(text, /float3 xformOp:translate = \(0\.5, 1, 1\)/);
  assert.doesNotMatch(usda(project({}), { ...geometry, colliders: [] }), /Colliders/);
});
