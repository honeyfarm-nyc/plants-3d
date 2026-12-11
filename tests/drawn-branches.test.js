import assert from "node:assert/strict";
import { test } from "node:test";
import { editHistory, strokeOffsets } from "../src/authoring.js";
import { project } from "../src/project.js";
import { centerline, grow, obj } from "../src/tree.js";

const stroke = { id: "drawn-1", parent: "trunk", attachment: 0.5, radius: 0.08,
  points: [[0.3, 0.25, 0], [0.8, 0.35, -0.1], [1.4, 0.8, -0.1]] };

test("drawn branches keep their local stroke, support edits, and export with the plant", () => {
  const state = project({ branches: 0, twigs: 2, gravity: 0.7, drawnBranches: [stroke] });
  assert.deepEqual(project(JSON.parse(JSON.stringify(state))).drawnBranches, [stroke]);
  for (const seed of [7, 39]) {
    const tree = grow({ ...state, seed });
    const parent = tree.segments[0];
    const item = tree.segments.find(item => item.id === stroke.id);
    assert.deepEqual(item.start, centerline(parent, 0.5));
    stroke.points.forEach((point, i) => {
      const actual = centerline(item, (i + 1) / stroke.points.length);
      actual.forEach((value, axis) => assert.ok(Math.abs(value - item.start[axis] - point[axis]) < 1e-9));
    });
    assert.equal(tree.segments.filter(item => item.parent === stroke.id).length, 2);
    assert.ok(tree.leaves.some(item => item.parent.startsWith(stroke.id + "/")));
  }
  assert.ok(obj(state).length > obj({ ...state, drawnBranches: [] }).length);
  assert.ok(grow({ ...state, pruned: [stroke.id] }).segments.every(item => item.id === "trunk"));
  const pinned = grow({ ...state, pinned: { [stroke.id]: [2, 1, 0] } }).segments[1];
  assert.ok(pinned.end.every((value, axis) => value === pinned.start[axis] + [2, 1, 0][axis]));
  assert.throws(() => project({ drawnBranches: [stroke, stroke] }), /unique drawn branch ID/);
});

test("stroke sampling preserves a corner and can be undone and redone as one edit", () => {
  const points = strokeOffsets([[0, 0], [14, 0], [14, -14]], { yaw: 0, pitch: 0, pixels: 14 });
  assert.deepEqual(points.map(point => point.map(n => n || 0)), [[1, 0, 0], [1, 1, 0]]);
  const before = project({});
  const after = project({ ...before, drawnBranches: [stroke] });
  const history = editHistory();
  history.record(before, after);
  assert.deepEqual(history.undo(after), before);
  assert.deepEqual(history.redo(before), after);
});
