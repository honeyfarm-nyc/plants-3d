import assert from "node:assert/strict";
import { test } from "node:test";
import { project } from "../src/project.js";
import { centerline, grow, mesh, subtract } from "../src/tree.js";

test("gravity keeps a vertically pinned twig finite and deep branches advancing", () => {
  const pinned = "branch-1/twig-1/twig-1";
  const input = { branches: 1, twigs: 1, twigDepth: 2, curvature: 0, gravity: 5 / 6, pinned: { [pinned]: [0, -1, 0] } };
  const tree = grow(input);
  const twig = tree.segments.find(item => item.id === pinned);
  assert.deepEqual(subtract(twig.end, twig.start), [0, -1, 0]);
  const { vertices, normals } = mesh(input, tree);
  assert.ok(vertices.every(vertex => vertex.every(Number.isFinite)));
  assert.ok(normals.every(normal => normal.every(Number.isFinite)));

  for (const wall of [null, 0.8]) {
    const crown = grow({ branches: 12, twigs: 2, twigDepth: 4, gravity: 1, curvature: 0.45, wall });
    for (const item of crown.segments.filter(segment => segment.parent)) {
      const chord = subtract(item.end, item.start);
      for (let i = 1; i <= 8; i++) {
        const step = subtract(centerline(item, i / 8), centerline(item, (i - 1) / 8));
        assert.ok(step.reduce((sum, value, axis) => sum + value * chord[axis], 0) > 0, item.id);
      }
    }
  }
});

const tips = input => grow(input).segments.filter(item => item.parent);
const mean = (items, axis) => items.reduce((sum, item) => sum + item.end[axis], 0) / items.length;

test("gravity droops branches and negative gravity lifts them, more on deeper twigs", () => {
  const base = { branches: 12, twigs: 2, twigDepth: 2 };
  const neutral = tips(base), weeping = tips({ ...base, gravity: 0.7 }), upright = tips({ ...base, gravity: -0.6 });
  assert.ok(mean(weeping, 1) < mean(neutral, 1) - 0.3, "weeping tips are lower");
  assert.ok(mean(upright, 1) > mean(neutral, 1) + 0.1, "upright tips are higher");
  const drop = depth => {
    const pick = list => list.filter(item => item.id.split("/").length === depth);
    const delta = (a, b) => mean(pick(a), 1) - mean(pick(a).map(item => b.find(other => other.id === item.id)), 1);
    return delta(neutral, weeping) / pick(neutral).reduce((s, i) => s + Math.hypot(...i.end.map((v, k) => v - i.start[k])), 0) * pick(neutral).length;
  };
  assert.ok(drop(3) > drop(2) && drop(2) > 0, "twigs droop more than branches relative to length");
  const trunk = grow({ ...base, gravity: 1 }).segments[0];
  assert.deepEqual(trunk.end, grow(base).segments[0].end, "gravity does not tilt the trunk");
});

test("phototropism turns growth toward the light", () => {
  const base = { branches: 16 };
  const east = tips({ ...base, phototropism: 0.8, lightAzimuth: 0, lightElevation: 20 });
  const west = tips({ ...base, phototropism: 0.8, lightAzimuth: 180, lightElevation: 20 });
  assert.ok(mean(east, 0) > mean(tips(base), 0) + 0.2);
  assert.ok(mean(west, 0) < mean(tips(base), 0) - 0.2);
  const leaning = grow({ phototropism: 1, lightAzimuth: 90, lightElevation: 0 }).segments[0];
  assert.ok(leaning.end[2] > 0.5, "the trunk leans toward a low light");
  assert.ok(grow({ phototropism: 1 }).segments[0].end[1] > 7.9, "overhead light keeps the trunk upright");
});

test("tropisms are deterministic, respect pins, and validate their ranges", () => {
  const input = { gravity: 0.5, phototropism: 0.5, lightAzimuth: 45, lightElevation: 40, pinned: { "branch-2": [1, 0.2, 0] } };
  assert.deepEqual(grow(input), grow(input));
  const pinned = grow(input).segments.find(item => item.id === "branch-2");
  assert.deepEqual(pinned.end.map((value, i) => +(value - pinned.start[i]).toFixed(12)), [1, 0.2, 0]);
  assert.deepEqual(grow(input).segments.map(item => item.id), grow({}).segments.map(item => item.id), "same hierarchy");
  for (const bad of [{ gravity: 2 }, { phototropism: -0.1 }, { lightAzimuth: 400 }, { lightElevation: 95 }]) {
    assert.throws(() => project(bad), error => error.field === Object.keys(bad)[0]);
  }
});
