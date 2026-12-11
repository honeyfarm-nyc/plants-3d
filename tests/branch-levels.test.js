import assert from "node:assert/strict";
import { test } from "node:test";
import { project } from "../src/project.js";
import { grow } from "../src/tree.js";

const level = { count: 3, length: 0.4, angle: 90, rotation: 120, curvature: 0, taper: 0.8 };
const second = { count: 2, length: 0.5, angle: 55, rotation: 180, curvature: 12, taper: 0.9 };
const input = { seed: 7, curvature: 0, leaves: 0, branches: 1, twigs: 0, branchLevels: [level, second] };

test("branch levels replace flat counts and preserve the hierarchy through serialization", () => {
  const state = project(JSON.parse(JSON.stringify(project(input))));
  assert.deepEqual(state.branchLevels, input.branchLevels);
  const tree = grow(state);
  assert.equal(tree.segments.length, 1 + 3 + 3 * 2);
  assert.equal(tree.segments.find(item => item.id === "branch-1/twig-2").parent, "branch-1");
  assert.deepEqual(grow(state), tree);
  assert.equal(grow(project({ ...state, graph: { twigs: "none" } })).segments.length, 4);
  assert.equal(grow(project({ ...state, pruned: ["branch-2"] })).segments.length, 7);
});

test("each geometry control affects its own level", () => {
  const state = project(input);
  const original = grow(state).segments;
  const baseline = original.find(item => item.id === "branch-2/twig-2");
  const main = original.find(item => item.id === "branch-2");
  for (const [key, value] of Object.entries({ length: 0.35, angle: 85, rotation: 95, curvature: -35, taper: 0.5 })) {
    const segments = grow(project({ ...state, branchLevels: [level, { ...second, [key]: value }] })).segments;
    assert.deepEqual(segments.find(item => item.id === main.id), main, key);
    assert.notDeepEqual(segments.find(item => item.id === baseline.id), baseline, key);
  }
});

test("branch level validation identifies invalid fields and oversized trees", () => {
  assert.throws(() => project({ branchLevels: [{ ...level, angle: 181 }] }), /departure|between/i);
  assert.throws(() => project({ branchLevels: Array(3).fill({ ...level, count: 100 }) }), /16,000/);
  assert.equal(Object.hasOwn(project({}), "branchLevels"), false);
});
