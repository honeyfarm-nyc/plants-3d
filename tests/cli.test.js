import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const cli = fileURLToPath(new URL("../apps/cli/main.js", import.meta.url));
const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });

test("CLI authors, inspects, restores and exports a project", () => {
  const folder = mkdtempSync(join(tmpdir(), "plants-cli-"));
  try {
    const file = join(folder, "tree.plants.json");
    const output = join(folder, "tree.obj");
    let result = run("project", "--output", file, "--seed", "8", "--height", "10",
      "--age", "0.8", "--branches", "8", "--spread", "1.2", "--twigs", "2",
      "--leaves", "5", "--leaf-size", "0.2", "--wall", "1.5", "--shade", "0.5",
      "--lod", "1", "--prune", "branch-2", "--pin", "branch-1=1,1,1");
    assert.equal(result.status, 0, result.stderr);
    const state = JSON.parse(readFileSync(file, "utf8"));
    assert.deepEqual(state, {version: 1, seed: 8, height: 10, age: 0.8, branches: 8,
      spread: 1.2, twigs: 2, leaves: 5, leafSize: 0.2, wall: 1.5, shade: 0.5, lod: 1,
      graph: {branches: "trunk", twigs: "branches", leaves: "tips"}, pruned: ["branch-2"], pinned: {"branch-1": [1, 1, 1]}});
    result = run("inspect", "--project", file);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(!JSON.parse(result.stdout).segments.some(item => item.id === "branch-2"));
    result = run("inspect", "--project", file, "--restore", "branch-2", "--unpin", "branch-1");
    assert.equal(result.status, 0, result.stderr);
    const restored = JSON.parse(result.stdout);
    assert.ok(restored.segments.some(item => item.id === "branch-2"));
    assert.deepEqual(restored.project.pinned, {});
    result = run("export", "--project", file, "--output", output);
    assert.equal(result.status, 0, result.stderr);
    assert.match(readFileSync(output, "utf8"), /^g Foliage$/m);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

test("CLI rejects invalid commands, input, and edits", () => {
  for (const args of [["unknown"], ["export", "--lod", "3"], ["project", "--pin", "branch-1=1,,2"],
    ["project", "--height", ""], ["project", "--prune", "trunk"]]) {
    const result = run(...args);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /plants-3d:/);
  }
});

test("CLI rewires graph inputs and validates connection types", () => {
  const result = run("inspect", "--branches-from", "none", "--twigs-from", "trunk",
    "--leaves-from", "twigs", "--prune", "trunk/twig-2");
  assert.equal(result.status, 0, result.stderr);
  const tree = JSON.parse(result.stdout);
  assert.deepEqual(tree.segments.map(item => item.id), ["trunk", "trunk/twig-1", "trunk/twig-3"]);
  assert.equal(tree.leaves, 18);
  const invalid = run("export", "--twigs-from", "leaves");
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /Invalid graph connection for twigs/);
});

test("CLI samples the same growth model from sapling to maturity", () => {
  const result = run("timeline", "--frames", "3", "--from", "0", "--to", "1", "--height", "8",
    "--branches", "4", "--twigs-from", "none", "--prune", "branch-1");
  assert.equal(result.status, 0, result.stderr);
  const { frames } = JSON.parse(result.stdout);
  assert.deepEqual(frames.map(({ age, trunkHeight, segments }) => [age, trunkHeight, segments]),
    [[0, 2, 1], [0.5, 5, 2], [1, 8, 4]]);
  for (const frame of frames) {
    const inspected = run("inspect", "--age", String(frame.age), "--height", "8", "--branches", "4",
      "--twigs-from", "none", "--prune", "branch-1");
    assert.equal(inspected.status, 0, inspected.stderr);
    assert.equal(JSON.parse(inspected.stdout).leaves, frame.leaves);
  }
  for (const args of [["timeline", "--frames", "1"], ["timeline", "--from", "0.8", "--to", "0.2"],
    ["timeline", "--to", ""], ["inspect", "--frames", "3"]]) assert.equal(run(...args).status, 1);
});
