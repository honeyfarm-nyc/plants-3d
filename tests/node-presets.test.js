import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { applyNodePreset, builtInNodePresets, captureNodePreset, validateNodePreset } from "../src/node-presets.js";
import { applyPreset, project } from "../src/project.js";
import { expandSpec } from "../apps/cli/spec.js";

test("captured presets only update settings in captured nodes after a JSON round trip", () => {
  const source = project({ ...applyPreset({}, "scots-pine"), twigs: 2, twigDepth: 3, leafShape: "needle" });
  const target = project({ ...applyPreset({}, "silver-birch"), seed: 127, pruned: ["branch-2"] });
  const captured = captureNodePreset(" Pine tips ", ["twigs", "leaves"], source);
  const restored = validateNodePreset(JSON.parse(JSON.stringify(captured)));
  assert.equal(restored.name, "Pine tips");
  assert.deepEqual(Object.keys(restored.nodes), ["twigs", "leaves"]);
  assert.deepEqual(applyNodePreset(target, restored), project({ ...target, ...restored.nodes.twigs, ...restored.nodes.leaves }));
  assert.throws(() => validateNodePreset({ ...restored, nodes: { twigs: { seed: 70 } } }),
    error => error.field === "nodePreset.nodes.twigs.seed");
  assert.throws(() => validateNodePreset({ ...restored, nodes: { twigs: { twigs: 1000 } } }),
    error => error.field === "nodePreset.nodes.twigs.twigs");
  for (const value of Object.values(builtInNodePresets)) assert.doesNotThrow(() => applyNodePreset(target, value));
});

test("CLI and specs share presets and preserve explicit setting precedence", async t => {
  const base = await mkdtemp(join(tmpdir(), "plants-node-presets-"));
  t.after(() => rm(base, { recursive: true, force: true }));
  const filename = "short.plants-nodes.json";
  const file = join(base, filename);
  const preset = {version: 1, name: "Short twigs", nodes: {twigs: {twigs: 2, twigDepth: 3}}};
  await writeFile(file, JSON.stringify(preset));
  const result = execFileSync(process.execPath, ["apps/cli/main.js", "project", "--json",
    "--preset", "silver-birch", "--node-preset", "needle-twigs", "--node-preset", file, "--twigs", "1"],
  { encoding: "utf8" });
  const state = JSON.parse(result).result;
  assert.equal(state.twigs, 1);
  assert.equal(state.twigDepth, 3);
  assert.equal(state.leafShape, "needle");
  assert.equal(state.species.preset, "silver-birch");

  const [job] = expandSpec({ preset: "silver-birch", nodePresets: ["needle-twigs", filename],
    project: { twigs: 1 }, outputs: [{ path: "plant.glb" }] }, base);
  assert.deepEqual(job.state, state);
  assert.throws(() => expandSpec({ nodePresets: ["missing.json"], outputs: [{ path: "plant.glb" }] }, base),
    error => error.field === "nodePresets.0");
});
