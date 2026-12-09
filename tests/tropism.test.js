import assert from "node:assert/strict";
import { test } from "node:test";
import { project } from "../src/project.js";
import { grow } from "../src/tree.js";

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
