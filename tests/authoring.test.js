import assert from "node:assert/strict";
import { test } from "node:test";
import { editHistory, shapePatch, viewPlaneDelta } from "../src/authoring.js";
import { project } from "../src/project.js";
import { centerline, grow, mesh } from "../src/tree.js";

test("drag deltas stay in the camera plane and match screen movement", () => {
  for (const [yaw, pitch] of [[0, 0], [0.6, 0.18], [-1.3, -0.8]]) {
    const pixels = 37;
    const [x, y, z] = viewPlaneDelta(12, -25, { yaw, pitch, pixels });
    const depth = z * Math.cos(yaw) + x * Math.sin(yaw);
    assert.ok(Math.abs((x * Math.cos(yaw) - z * Math.sin(yaw)) * pixels - 12) < 1e-10);
    assert.ok(Math.abs((-y * Math.cos(pitch) + depth * Math.sin(pitch)) * pixels + 25) < 1e-10);
    assert.ok(Math.abs(depth * Math.cos(pitch) + y * Math.sin(pitch)) < 1e-10);
  }
});

test("shape patches are independent of the base project", () => {
  const initial = project();
  const bent = shapePatch(initial, "branch-1", "bend", [0, 0, 0], [0, 0.1, -0.05]);
  const pinned = shapePatch(bent, "branch-1", "tip", [1, 1, 0], [0, 0.2, 0]);
  assert.deepEqual(initial.bends, {});
  assert.deepEqual(bent.bends, { "branch-1": [0, 0.1, -0.05] });
  assert.deepEqual(pinned.pinned, { "branch-1": [1, 1.2, 0] });
  assert.equal(shapePatch(initial, "branch-1", "tip", [1, 0, 0], [-1, 0, 0]), initial);
  assert.equal(shapePatch(initial, "trunk", "tip", [0, 8, 0], [1, 0, 0]), initial);
});

test("saved bends preserve branch endpoints and attach descendants after regeneration", () => {
  const state = project({ curvature: 0, bends: { "branch-1": [0, 0.12, 0.04] } });
  assert.deepEqual(project(JSON.parse(JSON.stringify(state))), state);
  for (const seed of [42, 19]) {
    const input = { ...state, seed };
    const baseline = grow({ ...input, bends: {} });
    const adjusted = grow(input);
    const segment = adjusted.segments.find(item => item.id === "branch-1");
    const original = baseline.segments.find(item => item.id === "branch-1");
    const twig = adjusted.segments.find(item => item.id === "branch-1/twig-1");
    assert.deepEqual(segment.bend, [0, 0.12, 0.04]);
    assert.deepEqual(segment.start, original.start);
    assert.deepEqual(segment.end, original.end);
    assert.deepEqual(twig.start, centerline(segment, 0.38));
  }
  const paused = project({ ...state, pruned: ["branch-1"] });
  assert.deepEqual(paused.bends, state.bends);
  assert.ok(!grow(paused).segments.some(item => item.id === "branch-1"));
});

test("strong bends are bounded and degenerate vectors do not create invalid mesh values", () => {
  const extreme = { branches: 2, bends: { trunk: [0, 300, 0], "branch-1": [300, 300, 300] } };
  assert.ok(mesh(extreme).vertices.every(vertex => vertex.every(Number.isFinite)));
  assert.deepEqual(grow({ bends: { trunk: [0, 0, 0] } }).segments[0].bend, [0, 0, 0]);
  assert.throws(() => project({ bends: { unknown: [0, 0, 0] } }), /Invalid bend/);
  assert.throws(() => project({ bends: { trunk: [Infinity, 0, 0] } }), /Invalid bend/);
  assert.throws(() => project({ bends: null }), /Invalid bend map/);
});

test("undo and redo preserve edit snapshots and discard obsolete redo steps", () => {
  const history = editHistory(2);
  const a = project({ height: 8 }), b = project({ height: 9 });
  const c = project({ height: 10 }), d = project({ height: 11 });
  history.record(a, a);
  assert.equal(history.canUndo, false);
  history.record(a, b);
  history.record(b, c);
  history.record(c, d);
  assert.equal(history.undo(d), c);
  assert.equal(history.undo(c), b);
  assert.equal(history.undo(b), b);
  assert.equal(history.redo(b), c);
  assert.equal(history.canRedo, true);
  history.record(c, a);
  assert.equal(history.canRedo, false);
  assert.equal(history.undo(a), c);
  history.reset();
  assert.equal(history.canUndo, false);
  assert.equal(history.canRedo, false);
});

test("spine node handles edit one node and keep the others", () => {
  const state = project({ spineNodes: 3 });
  const nodes = [[0.1, 0, 0], [0, 0.2, 0]];
  const moved = shapePatch(state, "branch-1", "node", nodes, [0.05, 0, -0.1], 1);
  assert.deepEqual(moved.spines["branch-1"], [[0.1, 0, 0], [0.05, 0.2, -0.1]]);
  assert.deepEqual(nodes[1], [0, 0.2, 0], "original is not mutated");
  assert.deepEqual(project(moved).spines, moved.spines);
});

test("edit history merges one control's gesture into a single undo step", () => {
  const history = editHistory();
  const states = [0, 1, 2, 3].map(height => ({ height }));
  history.record(states[0], states[1], "field:height");
  history.record(states[1], states[2], "field:height");
  history.record(states[2], states[3], "field:height");
  assert.deepEqual(history.undo(states[3]), states[0], "a slider drag is one edit");
  assert.deepEqual(history.redo(states[0]), states[3], "and redoes as one");
  history.record(states[3], { height: 4 }, "field:height");
  history.seal();
  history.record({ height: 4 }, { height: 5 }, "field:height");
  assert.deepEqual(history.undo({ height: 5 }), { height: 4 }, "a committed gesture is sealed");
  history.record({ height: 4 }, { height: 4, leaves: 2 }, "field:leaves");
  history.record({ height: 4, leaves: 2 }, { height: 4, leaves: 3 });
  assert.deepEqual(history.undo({ height: 4, leaves: 3 }), { height: 4, leaves: 2 }, "a plain edit is its own step");
  assert.deepEqual(history.undo({ height: 4, leaves: 2 }), { height: 4 }, "and ends the gesture before it");
  history.reset();
  assert.equal(history.canUndo, false);
  history.record({ a: 1 }, { a: 2 }, "volumes");
  history.undo({ a: 2 });
  history.record({ a: 1 }, { a: 3 }, "volumes");
  assert.equal(history.canRedo, false, "a new edit clears redo");
  assert.deepEqual(history.undo({ a: 3 }), { a: 1 }, "undo ended the earlier gesture");
});
