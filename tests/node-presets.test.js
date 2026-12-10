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
