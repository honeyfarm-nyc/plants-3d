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
    assert.deepEqual(state, {version: 1, form: "woody", inflorescence: "none", stemDiameter: 0.01, leafWidth: 0.48, leafAngle: 30,
      flowerSize: 0.04, petals: 5, florets: 12, floretSpacing: 0.015, flowerAngle: 60, stalkLength: 0.25,
      flowerShape: "flat", flowerDepth: 1, flowerFlare: 0.5, flowerColor: "#f2c94c", centerColor: "#7a5a1e", fruitColor: "#c0392b", spineColor: "#e6dcc0", leafShape: "card", phyllotaxis: "spiral",
      fruit: "none", leafProfile: [], petiole: 0, leafDroop: 0, leafFacing: 0, leafFold: 0, serration: 0, clusters: 1, fruitSize: 0.05,
      fruitCount: 1, stalks: 1, clump: 0.15, supportDiameter: 0.05, leafThickness: 0, weld: 0, attractors: 800,
      crownBase: 0.35, crown: "procedural", crownShape: "ellipsoid", seed: 8, height: 10, age: 0.8, branches: 8,
      spread: 1.2, curvature: 0.12, twigs: 2, leaves: 5, leafSize: 0.2, wall: 1.5, shade: 0.5, lod: 1,
      barkColor: "#88674b", leafColor: "#81aa52", textures: "none", images: {}, barkTileU: 1, barkTileV: 1, barkOffsetU: 0,
      barkOffsetV: 0, colliders: 0, colliderMin: 0.25, frondType: "pinnate", frondLength: 3, cactusShape: "columnar", ribs: 12, ribDepth: 0.12, spineLength: 0.03, bambooHabit: "clumping", barkStyle: "furrowed", barkRelief: 0, knots: 0, moss: 0, mossColor: "#6b8a3a", internodes: 14, rootFlare: 0, roots: 0, rootSize: 0.45, rootSpread: 1, buttress: 0, undergroundRoots: 0, rootDepth: 0.25, volumes: [], graph: {branches: "trunk", twigs: "branches", leaves: "tips"}, pruned: ["branch-2"], pinned: {"branch-1": [1, 1, 1]}, bends: {}, spines: {}, twigDepth: 1, spineNodes: 1, gnarl: 0, gravity: 0, phototropism: 0, lightAzimuth: 0, lightElevation: 90, selfShading: 0, regrowth: 0, prunedAt: {}});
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
    assert.equal(result.status, 2);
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
  assert.equal(invalid.status, 2);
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
    ["timeline", "--to", ""], ["inspect", "--frames", "3"]]) assert.equal(run(...args).status, 2);
});

test("CLI applies a species preset, scene volumes, and binary export settings", () => {
  const folder = mkdtempSync(join(tmpdir(), "plants-glb-"));
  try {
    const file = join(folder, "tree.glb");
    const controls = ["--preset", "silver-birch", "--bark-color", "#ededdf",
      "--volume", "obstacle:1,0,-1,2,12,1", "--volume", "shade:-2,0,-1,-1,12,1,0.8"];
    const authored = run("project", ...controls);
    assert.equal(authored.status, 0, authored.stderr);
    const config = JSON.parse(authored.stdout);
    assert.equal(config.barkColor, "#ededdf");
    assert.equal(config.height, 13);
    assert.deepEqual(config.volumes.map(volume => volume.kind), ["obstacle", "shade"]);
    const exported = run("export", ...controls, "--animation", "wind", "--output", file);
    assert.equal(exported.status, 0, exported.stderr);
    assert.equal(readFileSync(file).subarray(0, 4).toString(), "glTF");
    assert.equal(run("export", "--animation", "growth", "--format", "obj").status, 2);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

test("CLI exports procedural textures in GLB and rejects unknown texture modes", () => {
  const folder = mkdtempSync(join(tmpdir(), "plants-textures-"));
  try {
    const output = join(folder, "tree.glb");
    const result = run("export", "--branches", "3", "--textures", "procedural", "--output", output);
    assert.equal(result.status, 0, result.stderr);
    const bytes = readFileSync(output);
    const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
    assert.equal(json.images.length, 4);
    assert.equal(json.materials[1].alphaMode, "MASK");
    const invalid = run("project", "--textures", "photo");
    assert.equal(invalid.status, 2);
    assert.match(invalid.stderr, /Textures must be none or procedural/);
  } finally {
    rmSync(folder, { recursive: true });
  }
});
