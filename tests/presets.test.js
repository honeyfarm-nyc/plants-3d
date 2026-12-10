import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { applyPreset, categories, presets, project } from "../src/project.js";
import { renderPreview } from "../src/render.js";
import { triangleCount } from "../src/stats.js";
import { grow, mesh } from "../src/tree.js";

const cli = fileURLToPath(new URL("../apps/cli/main.js", import.meta.url));
const run = args => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });

test("every preset is valid, categorised, documented, and generates a reasonable plant", () => {
  assert.ok(Object.keys(presets).length >= 10);
  for (const [id, preset] of Object.entries(presets)) {
    assert.match(id, /^[a-z0-9-]+$/);
    assert.ok(Object.hasOwn(categories, preset.category), id + " category");
    assert.ok(preset.label && preset.scientificName && preset.description && Number.isInteger(preset.version), id + " metadata");
    const state = project(applyPreset({}, id));
    const tree = grow(state);
    const triangles = triangleCount(mesh(state, tree));
    assert.ok(tree.leaves.length + tree.flowers.length > (state.form === "woody" ? 50 : 12), id + " has foliage");
    assert.ok(triangles < 150000, id + " stays under 150k triangles (" + triangles + ")");
    const top = Math.max(...tree.segments.map(item => Math.max(item.start[1], item.end[1])));
    // Flowering stalks and spikes may rise above the plant's height.
    const flowering = state.inflorescence === "none" ? 0 : (state.form === "rosette" ? state.stalkLength : 0) +
      (["spike", "raceme"].includes(state.inflorescence) ? state.florets * state.floretSpacing : 0) + state.flowerSize + state.floretSpacing * 3;
    assert.ok(top > state.height * 0.6 && top < state.height * 1.6 + flowering, id + " height is plausible");
    assert.ok(existsSync(new URL("../docs/images/presets/" + id + ".png", import.meta.url)), id + " thumbnail (npm run thumbnails)");
    assert.ok(readFileSync(new URL("../README.md", import.meta.url), "utf8").includes("`" + id + "`"), id + " in README");
  }
  assert.deepEqual(Object.keys(categories), ["tree", "shrub", "flower", "small-plant"]);
  for (const category of Object.keys(categories)) assert.ok(Object.values(presets).some(preset => preset.category === category));
});

test("silver birch keeps its original settings so existing projects are unchanged", () => {
  assert.deepEqual(presets["silver-birch"].settings, { height: 13, branches: 30, spread: 0.86, curvature: 0.21, twigs: 3,
    leaves: 12, leafSize: 0.11, barkColor: "#cdc6b3", leafColor: "#91af56" });
});

test("applying a preset records species provenance that survives edits and validation", () => {
  const state = project(applyPreset(project({ seed: 9 }), "weeping-willow"));
  assert.deepEqual(state.species, { preset: "weeping-willow", presetVersion: 1, name: "Weeping willow",
    scientificName: "Salix babylonica", category: "tree" });
  assert.equal(state.seed, 9, "presets keep the seed");
  const edited = project({ ...state, gravity: 0.2 });
  assert.deepEqual(edited.species, state.species);
  assert.equal(project({}).species, undefined, "projects without a preset have no species");
  assert.throws(() => project({ species: { preset: "Not Valid" } }), error => error.field === "species");
  const species = renderPreview(state, mesh(state), { views: ["front"], size: 64 });
  assert.equal(species.width, 64);
});

test("CLI lists and filters presets and records species on use", () => {
  const all = JSON.parse(run(["presets", "--json"]).stdout);
  assert.equal(all.presets.length, Object.keys(presets).length);
  const shrubs = JSON.parse(run(["presets", "--category", "shrub", "--json"]).stdout);
  assert.ok(shrubs.presets.length > 0 && shrubs.presets.every(preset => preset.category === "shrub"));
  const flowers = JSON.parse(run(["presets", "--category", "flower", "--json"]).stdout).presets;
  assert.ok(flowers.length >= 3 && flowers.every(preset => preset.category === "flower"));
  const bad = run(["presets", "--category", "cactus", "--json"]);
  assert.equal(bad.status, 2);
  assert.deepEqual(JSON.parse(bad.stdout).error.allowed, Object.keys(categories));
  assert.match(run(["presets"]).stdout, /Common sunflower/);
  const made = JSON.parse(run(["project", "--preset", "norway-spruce"]).stdout);
  assert.equal(made.species.preset, "norway-spruce");
  const info = JSON.parse(run(["describe"]).stdout);
  assert.equal(info.presets["english-oak"].scientificName, "Quercus robur");
  assert.deepEqual(info.categories, categories);
});
