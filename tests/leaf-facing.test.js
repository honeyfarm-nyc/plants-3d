import assert from "node:assert/strict";
import { test } from "node:test";
import { grow } from "../src/tree.js";

test("leaf facing biases woody blades outward without moving their attachment", () => {
  const input = { seed: 7, branches: 6, twigs: 2, leaves: 5, leafShape: "ovate" };
  const original = grow(input);
  const oriented = grow({ ...input, leafFacing: 1 });
  assert.deepEqual(oriented.segments, original.segments);
  assert.deepEqual(oriented.leaves.map(({ id, points }) => [id, points[0]]),
    original.leaves.map(({ id, points }) => [id, points[0]]));
  for (const { points: [base, , tip] } of oriented.leaves) {
    const radial = Math.hypot(base[0], base[2]);
    if (radial < 1e-9) continue;
    const x = tip[0] - base[0];
    const z = tip[2] - base[2];
    assert.ok((x * base[0] + z * base[2]) / (radial * Math.hypot(x, z)) > 0.99999);
    assert.ok(tip[1] < base[1]);
  }
  assert.deepEqual(grow({ ...input, form: "stem", leafFacing: 1 }), grow({ ...input, form: "stem" }));
});
