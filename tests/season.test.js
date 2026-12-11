import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { glb } from "../src/glb.js";
import { applyPreset, project } from "../src/project.js";
import { renderPreview } from "../src/render.js";
import { foliageColor, foliageTints } from "../src/season.js";
import { grow, mesh, obj } from "../src/tree.js";

const cli = fileURLToPath(new URL("../apps/cli/main.js", import.meta.url));
const run = args => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
const preset = (id, extra = {}) => project({ ...applyPreset({}, id), ...extra });
const leafIds = state => grow(state).leaves.map(leaf => leaf.id);
const size = leaf => Math.hypot(...leaf.points[2].map((v, i) => v - leaf.points[0][i]));
function document(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + view.getUint32(12, true))));
}

test("deciduous trees emerge in spring, colour and thin in autumn, and go bare in winter", () => {
  const edits = { pinned: { "branch-2": [1, 0.8, 0] }, pruned: ["branch-3"] };
  const summer = preset("sugar-maple", { season: "summer", ...edits });
  const ids = leafIds(summer);
  const spring = grow({ ...summer, season: "spring" }), autumn = leafIds({ ...summer, season: "autumn" });
  assert.equal(grow({ ...summer, season: "winter" }).leaves.length, 0, "winter is bare");
  assert.ok(autumn.length < ids.length * 0.7 && autumn.length > ids.length * 0.4, "autumn drops about half");
  assert.ok(autumn.every(id => ids.includes(id)), "autumn keeps a subset of summer leaves");
  assert.ok(spring.leaves.length < ids.length, "spring has fewer leaves");
  const summerLeaf = grow(summer).leaves.find(leaf => leaf.id === spring.leaves[0].id);
  assert.ok(size(spring.leaves[0]) < size(summerLeaf) * 0.7, "spring leaves are smaller");
  for (const season of ["spring", "autumn", "winter"]) {
    assert.deepEqual(grow({ ...summer, season }).segments, grow(summer).segments, season + " keeps structure and edits");
  }
  assert.notEqual(foliageColor({ ...summer, season: "spring" }), foliageColor(summer));
});

test("evergreen presets keep their foliage through the year", () => {
  const summer = preset("norway-spruce", { season: "summer" });
  const count = leafIds(summer).length;
  for (const season of ["spring", "autumn", "winter"]) {
    assert.ok(leafIds({ ...summer, season }).length >= count * 0.85, season + " keeps most needles");
  }
  assert.notEqual(foliageColor({ ...summer, season: "winter" }), foliageColor(summer), "winter needles darken");
});

test("projects without a season are unchanged, and seasons round-trip through save and load", () => {
  const plain = preset("english-oak");
  assert.equal(plain.season, undefined);
  assert.equal(foliageColor(plain), plain.leafColor);
  assert.equal(obj(plain), obj({ ...applyPreset({}, "english-oak"), seasons: undefined }), "seasons table alone changes nothing");
  const saved = JSON.parse(JSON.stringify(preset("english-oak", { season: "autumn" })));
  assert.deepEqual(project(saved), saved);
  assert.equal(project({ season: "winter" }).seasons.winter.coverage, 0, "deciduous defaults without a preset");
  assert.throws(() => project({ season: "monsoon" }), error => error.field === "season");
  assert.throws(() => project({ seasons: { ...saved.seasons, autumn: { leafColor: "#ffffff", coverage: 2 } } }),
    error => error.field === "seasons.autumn.coverage");
  const folder = mkdtempSync(join(tmpdir(), "plants-season-"));
  try {
    const file = join(folder, "oak.plants.json");
    assert.equal(run(["project", "--preset", "english-oak", "--season", "autumn", "--output", file]).status, 0);
    const reloaded = JSON.parse(run(["project", "--project", file]).stdout);
    assert.equal(reloaded.season, "autumn");
    assert.equal(JSON.parse(run(["project", "--project", file, "--season", "none"]).stdout).season, undefined);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

test("autumn palettes reach GLB export and previews as per-leaf colours", () => {
  const autumn = preset("sugar-maple", { season: "autumn", branches: 6 });
  const geometry = mesh(autumn);
  const tints = foliageTints(autumn, geometry);
  const leafColours = new Set();
  for (const part of geometry.parts.filter(part => part.id.includes("/leaf-"))) leafColours.add(tints.slice(part.first * 3, part.first * 3 + 3).join());
  assert.ok(leafColours.size >= 3, "several palette colours are used");
  const wood = geometry.parts.find(part => part.id === "trunk");
  assert.deepEqual([...tints.slice(wood.first * 3, wood.first * 3 + 3)], [1, 1, 1], "wood stays white");
  const autumnDoc = document(glb(autumn));
  assert.ok(Number.isInteger(autumnDoc.meshes[0].primitives[0].attributes.COLOR_0));
  assert.deepEqual(autumnDoc.materials[1].pbrMetallicRoughness.baseColorFactor, [1, 1, 1, 1]);
  const summerDoc = document(glb({ ...autumn, season: "summer" }));
  assert.equal(summerDoc.meshes[0].primitives[0].attributes.COLOR_0, undefined, "single-colour seasons need no vertex colours");
  const options = { views: ["front"], size: 96 };
  assert.notDeepEqual(renderPreview(autumn, geometry, options).png, renderPreview({ ...autumn, season: "summer" }, mesh({ ...autumn, season: "summer" }), options).png);
});

test("the CLI and describe expose seasons", () => {
  const info = JSON.parse(run(["describe"]).stdout);
  assert.deepEqual(info.parameters.season.values, ["spring", "summer", "autumn", "winter", "none"]);
  const winter = JSON.parse(run(["inspect", "--preset", "sugar-maple", "--season", "winter", "--backend", "js", "--json"]).stdout);
  assert.equal(winter.stats.leaves, 0);
  const bad = run(["project", "--season", "monsoon", "--json"]);
  assert.equal(bad.status, 2);
  assert.equal(JSON.parse(bad.stdout).error.field, "season");
});
