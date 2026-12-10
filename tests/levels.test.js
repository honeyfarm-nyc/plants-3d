import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { glb } from "../src/glb.js";
import { presets, project } from "../src/project.js";
import { centerline, grow, mesh, obj, spineOffset } from "../src/tree.js";

const hash = data => createHash("sha256").update(data).digest("hex").slice(0, 16);

test("projects without the new settings produce byte-identical files", () => {
  // Checksums recorded on develop before branch levels and spines were added; the OBJ ones were updated once when
  // OBJ texture coordinates switched to bottom-left origin (vt v = 1 - v), with every other line unchanged.
  const golden = {
    default: [{}, "208d4be71aaf461a", "83f82f93b2f78922"],
    // Silver birch version 1 settings (version 2 added smooth bark).
    birch: [{ height: 13, branches: 30, spread: 0.86, curvature: 0.21, twigs: 3, leaves: 12, leafSize: 0.11,
      barkColor: "#cdc6b3", leafColor: "#91af56" }, "ddddcb7057d41c37", "8ce9277775589727"],
    edited: [{ branches: 9, curvature: 0.3, wall: 1.2, pruned: ["branch-2"], pinned: { "branch-1": [1, 0.5, -0.3] },
      bends: { "branch-3": [0.2, 0.1, 0] }, volumes: [{ kind: "obstacle", min: [0.8, 0, -1], max: [2, 9, 1] }] },
      "2e205830a2301842", "8ebc7db7ebc2691f"],
    trunkTwigs: [{ lod: 1, graph: { branches: "none", twigs: "trunk", leaves: "twigs" } }, "d63fa02d45d64ff8", "ac79fc507e7ce93b"],
    sapling: [{ age: 0.37, lod: 2 }, "714d502c1e121b84", "4bcf245e5173dab4"]
  };
  // OBJ rounds to 9 significant digits, so its checksum is stable across Node versions. GLB stores raw
  // float32 values whose last bits can differ between V8 math libraries, so it is compared within one run.
  for (const [name, [input, objHash]] of Object.entries(golden)) {
    assert.equal(hash(obj(input)), objHash, name + " OBJ");
    assert.equal(hash(obj({ ...input, twigDepth: 1, spineNodes: 1, gnarl: 0.4 })), objHash, name + " explicit defaults");
    assert.deepEqual(glb({ ...input, twigDepth: 1, spineNodes: 1, gnarl: 0.4 }, { animation: "growth" }),
      glb(input, { animation: "growth" }), name + " GLB");
  }
});

test("twig levels repeat with stable ancestry IDs that edits can target", () => {
  const input = { branches: 3, twigs: 2, twigDepth: 3, leaves: 2 };
  const tree = grow(input);
  const ids = tree.segments.map(item => item.id);
  assert.equal(ids.length, 1 + 3 * (1 + 2 + 4 + 8));
  assert.ok(ids.includes("branch-1/twig-2/twig-1/twig-2"));
  for (const item of tree.segments.filter(item => item.parent)) {
    assert.ok(ids.includes(item.parent));
    assert.ok(item.id.startsWith(item.parent + "/") || item.parent === "trunk");
  }
  assert.deepEqual(grow({ ...input, seed: 99 }).segments.map(item => item.id), ids, "IDs do not depend on the seed");
  const deep = "branch-1/twig-2/twig-1";
  const pruned = grow({ ...input, pruned: [deep] }).segments.map(item => item.id);
  assert.ok(!pruned.some(id => id === deep || id.startsWith(deep + "/")), "pruning removes the subtree");
  const pinned = grow({ ...input, pinned: { [deep]: [0.1, 0.2, 0.3] } }).segments.find(item => item.id === deep);
  assert.deepEqual(pinned.end.map((value, i) => +(value - pinned.start[i]).toFixed(12)), [0.1, 0.2, 0.3]);
  const leaves = grow({ ...input, graph: { leaves: "twigs" } }).leaves;
  assert.ok(leaves.some(leaf => leaf.parent.split("/").length === 4), "deepest twigs carry leaves");
  // Space-colonization crowns name up to 12 twig levels; deeper IDs are still rejected.
  assert.throws(() => project({ pruned: ["branch-1/" + Array(13).fill("twig-1").join("/")] }));
  assert.throws(() => project({ twigDepth: 5 }));
});

test("spine nodes bend branches through their control points and children follow", () => {
  const spines = { "branch-1": [[0.3, 0, 0], [0, 0.2, -0.1], [0.1, 0, 0.2]] };
  const tree = grow({ branches: 3, twigs: 2, spineNodes: 4, spines });
  const branch = tree.segments.find(item => item.id === "branch-1");
  assert.deepEqual(branch.nodes, spines["branch-1"]);
  for (let k = 1; k <= 3; k++) {
    const base = grow({ branches: 3, twigs: 2 }).segments.find(item => item.id === "branch-1");
    const expected = centerline(base, k / 4).map((value, c) => value + spines["branch-1"][k - 1][c]);
    centerline(branch, k / 4).forEach((value, c) => assert.ok(Math.abs(value - expected[c]) < 1e-12));
  }
  assert.deepEqual(centerline(branch, 0), branch.start);
  centerline(branch, 1).forEach((value, c) => assert.ok(Math.abs(value - branch.end[c]) < 1e-12));
  const twig = tree.segments.find(item => item.id === "branch-1/twig-1");
  assert.deepEqual(twig.start, centerline(branch, 0.38), "twigs attach to the edited spine");
  const [, slope] = spineOffset([[1, 0, 0]], 0.5);
  const step = 1e-6;
  const numeric = (spineOffset([[1, 0, 0]], 0.5 + step)[0][0] - spineOffset([[1, 0, 0]], 0.5 - step)[0][0]) / (2 * step);
  assert.ok(Math.abs(slope[0] - numeric) < 1e-5, "analytic spine slope matches");

  const gnarled = grow({ branches: 3, spineNodes: 3, gnarl: 0.3 }).segments.find(item => item.id === "branch-2");
  assert.equal(gnarled.nodes.length, 2);
  assert.ok(gnarled.nodes.some(node => Math.hypot(...node) > 0));
  assert.deepEqual(grow({ branches: 3, spineNodes: 3, gnarl: 0.3 }).segments.map(item => item.nodes),
    grow({ branches: 3, spineNodes: 3, gnarl: 0.3 }).segments.map(item => item.nodes), "deterministic");
  const surface = mesh({ branches: 3, spineNodes: 3, gnarl: 0.3 });
  assert.ok(surface.vertices.length > mesh({ branches: 3 }).vertices.length, "more rings along multi-node spines");
  assert.ok(surface.normals.every(normal => Math.abs(Math.hypot(...normal) - 1) < 1e-9));
  assert.throws(() => project({ spines: { "branch-1": [[1, 2]] } }), error => error.field === "spines.branch-1");
});
