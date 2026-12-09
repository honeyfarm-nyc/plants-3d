import assert from "node:assert/strict";
import { test } from "node:test";
import { project } from "../packages/core/project.js";
import { grow, mesh, obj, subtract } from "../packages/core/tree.js";

test("default projects are versioned and round-trip", () => {
  const state = project();
  assert.deepEqual(project(JSON.parse(JSON.stringify(state))), state);
  assert.throws(() => project({ version: 2 }));
  for (const input of [{lod: 3}, {height: Infinity}, {branches: 2.5}, {wall: -1},
    {pruned: ["trunk"]}, {pinned: {"branch-1": [0, 0, 0]}}]) {
    assert.throws(() => project(input));
  }
});

test("seeds reproduce geometry and change geometry without changing IDs", () => {
  assert.equal(obj({seed: 42}), obj({seed: 42}));
  assert.notEqual(obj({seed: 42}), obj({seed: 43}));
  assert.deepEqual(grow({seed: 42}).segments.map(item => item.id),
    grow({seed: 43}).segments.map(item => item.id));
});

test("component controls affect the corresponding stage", () => {
  const tree = grow({branches: 4, twigs: 2, leaves: 3});
  assert.equal(tree.segments.length, 13);
  assert.equal(tree.leaves.length, 24);
  assert.equal(grow({branches: 4, twigs: 0, leaves: 3}).leaves.length, 12);
  assert.equal(grow({branches: 4, twigs: 0, leaves: 0}).leaves.length, 0);
});

test("prune removes descendants, preserves siblings, and can be undone", () => {
  const uncut = grow({});
  const cut = grow({pruned: ["branch-1"]});
  assert.deepEqual(cut.segments, uncut.segments.filter(item =>
    item.id !== "branch-1" && item.parent !== "branch-1"));
  assert.ok(cut.leaves.every(leaf => !leaf.parent.startsWith("branch-1/")));
  assert.deepEqual(grow({pruned: []}), uncut);
});

test("pins preserve local endpoint offsets across growth and seed updates", () => {
  const p = { pinned: { "branch-1": [1, 1, 1] } };
  for (const options of [{age: 0.4}, {seed: 19}]) {
    const tree = grow({ ...p, ...options });
    const branch = tree.segments.find(item => item.id === "branch-1");
    assert.ok(subtract(branch.end, branch.start).every(value => Math.abs(value - 1) < 1e-10));
    assert.ok(tree.segments.some(item => item.parent === branch.id));
  }
});

test("maturity, shade, and a wall affect growth", () => {
  assert.equal(grow({age: 0}).segments.length, 1);
  assert.ok(grow({age: 0.5}).segments.length < grow({age: 1}).segments.length);
  const open = grow({}).segments[1].end[0];
  const shade = grow({shade: 1}).segments[1].end[0];
  assert.ok(shade < open);
  const wall = grow({wall: 0.4});
  assert.ok(wall.segments.every(item => item.start[0] <= 0.4 && item.end[0] <= 0.4));
  assert.ok(mesh({wall: 0.4}).vertices.every(point => point[0] <= 0.4 + 1e-10));
});

test("LOD reduces detail and every OBJ face refers to a valid vertex", () => {
  const levels = [0, 1, 2].map(lod => mesh({lod}));
  for (let i = 1; i < levels.length; i++) {
    assert.ok(levels[i].vertices.length < levels[i - 1].vertices.length);
    assert.ok(levels[i].foliage.length < levels[i - 1].foliage.length);
  }
  for (const [lod, level] of levels.entries()) {
    const text = obj({lod});
    assert.ok(text.includes("g Wood") && text.includes("g Foliage"));
    for (const row of text.split("\n").filter(line => line.startsWith("f "))) {
      assert.ok(row.slice(2).split(" ").every(vertex => vertex.split("/").map(Number).every(i => i > 0 && i <= level.vertices.length)));
    }
  }
});

test("saved projects without a graph retain the original terminal foliage rule", () => {
  const original = { branches: 3, twigs: 2, leaves: 2 };
  assert.deepEqual(grow(original), grow({ ...original,
    graph: { branches: "trunk", twigs: "branches", leaves: "tips" } }));
  assert.throws(() => project({ graph: { branches: "twigs" } }), /Invalid graph connection/);
  assert.throws(() => project({ graph: { output: "leaves" } }), /Invalid graph connection/);
  assert.throws(() => project({ graph: null }), /Expected a graph/);
});

test("graph connections route geometry and preserve inactive segment edits", () => {
  const disconnected = project({ graph: { branches: "none", twigs: "branches" } });
  assert.deepEqual(grow(disconnected).segments.map(item => item.id), ["trunk"]);
  const rewired = project({ graph: { branches: "none", twigs: "trunk", leaves: "twigs" },
    leaves: 2, pruned: ["trunk/twig-2", "branch-1"] });
  const tree = grow(rewired);
  assert.deepEqual(tree.segments.map(item => item.id), ["trunk", "trunk/twig-1", "trunk/twig-3"]);
  assert.equal(tree.leaves.length, 4);
  assert.ok(tree.leaves.every(leaf => leaf.parent.startsWith("trunk/twig-")));
  assert.equal(mesh({ ...rewired, lod: 2 }).wood.length, 12);
  const reconnected = { ...rewired, graph: { branches: "trunk", twigs: "branches", leaves: "branches" } };
  const restored = grow(reconnected);
  assert.ok(restored.segments.some(item => item.id === "branch-2/twig-1"));
  assert.ok(!restored.segments.some(item => item.id === "branch-1"));
  assert.ok(restored.leaves.every(leaf => !leaf.parent.includes("/")));
  assert.equal(grow({ ...rewired, graph: { ...rewired.graph, leaves: "none" } }).leaves.length, 0);
});
