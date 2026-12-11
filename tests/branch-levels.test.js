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

test("crown profiles move the longest limbs without changing branch attachments", () => {
  const state = project({ ...input, branchLevels: [{ ...level, count: 9 }] });
  const segments = profile => grow(project({ ...state, branchProfile: profile })).segments;
  const lengths = profile => segments(profile).slice(1).map(({ start, end }) =>
    Math.hypot(...end.map((value, axis) => value - start[axis])));
  const attachments = profile => segments(profile).map(({ id, parent, start }) => ({ id, parent, start }));
  const longest = values => values.indexOf(Math.max(...values));
  assert.equal(longest(lengths("cone")), 0);
  assert.equal(longest(lengths("ellipsoid")), 4);
  assert.equal(longest(lengths("vase")), 8);
  assert.deepEqual(attachments("cone"), attachments("ellipsoid"));
  assert.deepEqual(grow(state).segments, segments("classic"));
  assert.throws(() => project({ ...state, branchProfile: "unknown" }), /Unknown branch profile/);
});

test("a trunk fork starts both leaders at one junction and gives each a crown", () => {
  const state = project({ ...input, height: 10, trunkFork: { height: 0.3, angle: 46 },
    branchLevels: [level] });
  const { segments } = grow(state);
  const trunk = segments.find(item => item.id === "trunk");
  const leaders = segments.filter(item => item.parent === "trunk");
  assert.deepEqual(trunk.end, [0, 3, 0]);
  assert.equal(leaders.length, 2);
  for (const leader of leaders) {
    assert.deepEqual(leader.start, trunk.end);
    assert.equal(leader.end[1], 10);
    assert.equal(segments.filter(item => item.parent === leader.id).length, level.count);
  }
  const [a, b] = leaders.map(({ start, end }) => end.map((value, i) => value - start[i]));
  const angle = Math.acos(a.reduce((sum, value, i) => sum + value * b[i], 0) / (Math.hypot(...a) * Math.hypot(...b)));
  assert.ok(Math.abs(angle * 180 / Math.PI - 46) < 1e-9);
  assert.throws(() => project({ trunkFork: { height: 0.3, angle: 46 } }), /requires branchLevels/);
});
