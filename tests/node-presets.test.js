import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { applyPreset, project } from "../src/project.js";
import { applyNodePreset, captureNodePreset, nodeIds, nodePresets, validNodePreset } from "../src/node-presets.js";
import { catalogue } from "../src/describe.js";
import { expandSpec } from "../apps/cli/spec.js";

const run = promisify(execFile);
const cli = fileURLToPath(new URL("../apps/cli/main.js", import.meta.url));
const oak = () => project(applyPreset({}, "english-oak"));

test("built-in node presets are valid and list real nodes", () => {
  assert.ok(Object.keys(nodePresets).length >= 6);
  for (const [id, preset] of Object.entries(nodePresets)) {
    assert.doesNotThrow(() => validNodePreset(preset, id), id);
    assert.ok(preset.nodes.every(node => Object.hasOwn(nodeIds, node)), id);
  }
  assert.deepEqual(Object.keys(catalogue().nodePresets.builtIn), Object.keys(nodePresets));
});

test("applying a node preset changes only that node's settings", () => {
  const before = oak();
  const after = applyNodePreset(before, "needle-twigs");
  const changed = Object.keys(after).filter(key => JSON.stringify(after[key]) !== JSON.stringify(before[key]));
  const allowed = new Set(Object.keys(nodePresets["needle-twigs"].settings));
  assert.ok(changed.length > 0);
  assert.ok(changed.every(key => allowed.has(key)), "unexpected changes: " + changed.filter(key => !allowed.has(key)));
  assert.equal(after.height, before.height);
  assert.equal(after.seed, before.seed);
});

test("a form-changing preset keeps the leaf source valid", () => {
  const palm = applyNodePreset(oak(), "palm-fronds");
  assert.equal(palm.form, "palm");
  assert.doesNotThrow(() => project(palm));
});

test("capture round-trips a node's settings onto another plant", () => {
  const source = applyNodePreset(oak(), "daisy-heads");
  const saved = captureNodePreset(source, ["flowers"], { name: "my-heads" });
  assert.equal(saved.format, "plants-3d-node-preset");
  assert.equal(saved.name, "my-heads");
  assert.ok(!("seed" in saved.settings));
  const target = applyNodePreset(project(applyPreset({}, "silver-birch")), JSON.parse(JSON.stringify(saved)));
  for (const [key, value] of Object.entries(saved.settings)) assert.deepEqual(target[key], value, key);
});

test("invalid node presets are rejected with a field", () => {
  assert.throws(() => validNodePreset({ nodes: ["nope"], settings: {} }, "x"), error => error.field?.startsWith("x"));
  assert.throws(() => validNodePreset({ nodes: ["twigs"], settings: { height: 3 } }, "x"), error => error.field?.startsWith("x"));
  assert.throws(() => applyNodePreset(oak(), "no-such-preset"));
});

test("the CLI applies built-in and saved node presets in order", async () => {
  const dir = await mkdtemp(join(tmpdir(), "node-presets-"));
  const file = join(dir, "few-leaves.json");
  await writeFile(file, JSON.stringify({ format: "plants-3d-node-preset", version: 1, nodes: ["leaves"], settings: { leaves: 3 } }));
  const { stdout } = await run(process.execPath, [cli, "project", "--preset", "english-oak", "--node-preset", "needle-twigs",
    "--node-preset", file, "--json"], { maxBuffer: 1 << 28 });
  const result = JSON.parse(stdout).result;
  assert.equal(result.leafShape, nodePresets["needle-twigs"].settings.leafShape);
  assert.equal(result.leaves, 3);
  const failure = await run(process.execPath, [cli, "project", "--node-preset", "nope", "--json"]).catch(error => error);
  assert.equal(JSON.parse(failure.stdout).error.code, "UNKNOWN_PRESET");
});

test("specs apply nodePresets between preset and project", async () => {
  const dir = await mkdtemp(join(tmpdir(), "node-presets-spec-"));
  await writeFile(join(dir, "few.json"), JSON.stringify({ nodes: ["leaves"], settings: { leaves: 3 } }));
  const jobs = expandSpec({ name: "t", preset: "english-oak", nodePresets: ["daisy-heads", "few.json"],
    project: { leaves: 5 }, outputs: [{ path: "t.glb" }] }, dir);
  const settings = jobs[0].project ?? jobs[0].settings ?? jobs[0].state;
  assert.equal(settings.inflorescence, nodePresets["daisy-heads"].settings.inflorescence);
  assert.equal(settings.leaves, 5);
  assert.throws(() => expandSpec({ name: "t", nodePresets: ["nope"], outputs: [{ path: "t.glb" }] }, dir),
    error => error.field?.endsWith("nodePresets.0"));
});

test("per-node preset files are accepted and keep each setting with its node", () => {
  const target = project({ ...applyPreset({}, "silver-birch"), seed: 127, pruned: ["branch-2"] });
  const perNode = { version: 1, name: " Pine tips ", nodes: { twigs: { twigs: 2, twigDepth: 3 }, leaves: { leafShape: "needle" } } };
  const preset = validNodePreset(JSON.parse(JSON.stringify(perNode)));
  assert.equal(preset.label, "Pine tips");
  assert.deepEqual(preset.nodes, ["twigs", "leaves"]);
  assert.deepEqual(applyNodePreset(target, preset), project({ ...target, twigs: 2, twigDepth: 3, leafShape: "needle" }));
  assert.throws(() => validNodePreset({ ...perNode, nodes: { twigs: { seed: 70 } } }), error => error.field === "nodePreset.nodes.twigs.seed");
  assert.throws(() => validNodePreset({ ...perNode, nodes: { twigs: { leafShape: "needle" } } }),
    error => error.field === "nodePreset.nodes.twigs.leafShape");
  assert.throws(() => validNodePreset({ nodes: ["twigs"], settings: { twigs: 1000 } }), error => error.field === "nodePreset.settings.twigs");
});

test("explicit flags and spec project settings win over node presets, and forests take them per species", async () => {
  const dir = await mkdtemp(join(tmpdir(), "node-presets-order-"));
  await writeFile(join(dir, "short.plants-nodes.json"), JSON.stringify({ version: 1, name: "Short twigs", nodes: { twigs: { twigs: 2, twigDepth: 3 } } }));
  const { stdout } = await run(process.execPath, [cli, "project", "--json", "--preset", "silver-birch", "--node-preset", "needle-twigs",
    "--node-preset", join(dir, "short.plants-nodes.json"), "--twigs", "1"], { maxBuffer: 1 << 28 });
  const state = JSON.parse(stdout).result;
  assert.deepEqual([state.twigs, state.twigDepth, state.leafShape, state.species.preset], [1, 3, "needle", "silver-birch"]);
  const [job] = expandSpec({ preset: "silver-birch", nodePresets: ["needle-twigs", "short.plants-nodes.json"], project: { twigs: 1 },
    outputs: [{ path: "plant.glb" }] }, dir);
  assert.deepEqual(job.state, state);
  const forest = expandSpec({ name: "f", placements: "p.json", forest: { count: 2, species: [{ preset: "silver-birch", nodePresets: ["needle-twigs"] }] } }, dir);
  const birch = JSON.stringify(forest);
  assert.match(birch, /"leafShape":"needle"/);
  assert.throws(() => expandSpec({ name: "f", placements: "p.json", forest: { species: [{ preset: "silver-birch", nodePresets: ["missing.json"] }] } }, dir),
    error => error.field?.endsWith("species.0.nodePresets.0"));
});
