import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { mesh } from "../src/engine.js";
import { applyPreset, project } from "../src/project.js";
import { plantStats } from "../src/stats.js";
import { faceGroups, surfaces } from "../src/surfaces.js";
import { grow } from "../src/tree.js";
import { usda } from "../src/usd.js";

const cli = new URL("../apps/cli/main.js", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const python = process.platform === "win32" ? "python" : "python3";
const hasUsd = spawnSync(python, ["-c", "import pxr"]).status === 0;
const array = (text, name) => JSON.parse(text.match(new RegExp(name + " = (\\[[^\\]]*\\])"))[1]);

test("USDA export writes one mesh per surface with consistent topology and a material each", () => {
  const plant = applyPreset(project({ lod: 1, seed: 4 }), "common-sunflower");
  const geometry = mesh(plant);
  const text = usda(plant, geometry, { name: "2 sunflowers!" });
  assert.match(text, /^#usda 1\.0\n/);
  assert.match(text, /defaultPrim = "_2_sunflowers"/);
  assert.match(text, /upAxis = "Y"/);
  assert.match(text, /metersPerUnit = 1\n/);
  const groups = faceGroups(geometry);
  const used = surfaces.filter((_, i) => groups[i].length);
  assert.ok(used.length >= 3, "wood, foliage and petals at least");
  const blocks = text.split(/\n    def Mesh /).slice(1);
  assert.equal(blocks.length, used.length);
  blocks.forEach((block, i) => {
    const surface = used[i], faces = groups[surfaces.indexOf(surface)];
    assert.ok(block.startsWith(`"${surface.obj}"`));
    const counts = array(block, "faceVertexCounts"), indices = array(block, "faceVertexIndices");
    assert.equal(counts.length, faces.length);
    assert.equal(indices.length, counts.reduce((sum, n) => sum + n, 0));
    const points = block.match(/point3f\[\] points = \[(.*)\]/)[1].split("), (").length;
    assert.equal(Math.max(...indices) + 1, points);
    assert.equal(block.match(/primvars:st = \[(.*)\] \(/)[1].split("), (").length, points);
    assert.match(block, new RegExp(`material:binding = </_2_sunflowers/Materials/${surface.obj}>`));
    assert.match(text, new RegExp(`def Material "${surface.obj}"`));
  });
  assert.equal(usda(plant, geometry, { name: "2 sunflowers!" }), text, "deterministic");
});

test("the CLI and generate specs write .usda files, and reject GLB-only options for them", () => {
  const dir = mkdtempSync(join(tmpdir(), "plants-usd-"));
  try {
    const out = JSON.parse(execFileSync(process.execPath, [cli, "export", "--preset", "hosta", "--output", join(dir, "hosta.usda"), "--json"], { encoding: "utf8" }));
    assert.equal(out.outputs[0].format, "usda");
    assert.match(readFileSync(join(dir, "hosta.usda"), "utf8"), /defaultPrim = "hosta"/);
    const bad = spawnSync(process.execPath, [cli, "export", "--preset", "hosta", "--format", "usda", "--animation", "wind", "--json"], { encoding: "utf8" });
    assert.equal(JSON.parse(bad.stdout).error.field, "animation");
    writeFileSync(join(dir, "spec.json"), JSON.stringify({ preset: "boxwood", outputs: [{ path: "out/box.usda", lod: 2 }] }));
    const spec = JSON.parse(execFileSync(process.execPath, [cli, "generate", "--spec", join(dir, "spec.json"), "--json"], { encoding: "utf8" }));
    assert.equal(spec.outputs[0].format, "usda");
    assert.match(readFileSync(join(dir, "out", "box.usda"), "utf8"), /def Mesh "Wood"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("OpenUSD loads and validates the export", { skip: !hasUsd && "needs pip install usd-core" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "plants-usd-"));
  try {
    const files = ["english-oak", "common-sunflower", "apple-tree"].map(id => {
      const plant = applyPreset(project({ lod: 2, seed: 1 }), id);
      const path = join(dir, id + ".usda");
      writeFileSync(path, usda(plant, mesh(plant), { name: id }));
      return { path, stats: plantStats(grow(plant), mesh(plant)) };
    });
    const script = new URL("../scripts/verify-usd.py", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
    const results = execFileSync(python, [script, ...files.map(file => file.path)], { encoding: "utf8" }).trim().split("\n").map(line => JSON.parse(line));
    results.forEach((result, i) => {
      assert.deepEqual(result.errors, [], result.path);
      assert.ok(result.validators > 10);
      assert.equal(result.upAxis, "Y");
      assert.equal(result.metersPerUnit, 1);
      const { min, max } = files[i].stats.bounds;
      for (let axis = 0; axis < 3; axis++) {
        assert.ok(Math.abs(result.min[axis] - min[axis]) < 2e-4 && Math.abs(result.max[axis] - max[axis]) < 2e-4, result.path);
      }
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("OBJ and USD reference texture images written beside them", async () => {
  const { textureFiles } = await import("../src/texture-files.js");
  const { mtl, obj } = await import("../src/tree.js");
  const { toDataUrl } = await import("../src/images.js");
  const leaf = toDataUrl(new Uint8Array(readFileSync(new URL("./fixtures/leaf.png", import.meta.url))), "image/png");
  const plant = project({ form: "stem", height: 0.4, branches: 1, inflorescence: "single", textures: "procedural", images: { leaf } });
  const geometry = mesh(plant);
  const { files, maps } = textureFiles(plant, "herb", { geometry });
  assert.deepEqual(files.map(file => file.name), ["herb_bark.png", "herb_bark_normal.png", "herb_leaf.png", "herb_petal.png",
    "herb_leaf_normal.png"], "the procedural leaf texture petals use never takes the imported leaf image's name");
  assert.deepEqual(maps.leaf, { color: "herb_leaf.png" }, "an imported colour image replaces the procedural normal map");
  assert.deepEqual(maps.petal, { color: "herb_petal.png", normal: "herb_leaf_normal.png" });
  assert.deepEqual(files[2].bytes, new Uint8Array(readFileSync(new URL("./fixtures/leaf.png", import.meta.url))));
  assert.equal(textureFiles(project({ textures: "procedural" }), "tree", { geometry: mesh(project({})) }).files.length, 4,
    "no petal images for a plant without flowers");
  const library = mtl(plant, { maps });
  assert.match(library, /^newmtl Foliage\nKd 1\.0000 1\.0000 1\.0000\n(?:.*\n){5}map_Kd herb_leaf\.png\nmap_d herb_leaf\.png$/m);
  assert.match(library, /^map_Bump herb_bark_normal\.png$/m);
  // OBJ and USD put the texture origin at the bottom of the image; the mesh's UVs are glTF's (top).
  const [u, v] = geometry.uv[0];
  assert.match(obj(plant, geometry), new RegExp("^vt " + Number(u.toPrecision(9)) + " " + Number((1 - v).toPrecision(9)) + "$", "m"));
  const text = usda(plant, geometry, { name: "herb", maps });
  assert.match(text, /color3f inputs:diffuseColor\.connect = <\/herb\/Materials\/Foliage\/Color\.outputs:rgb>/);
  assert.match(text, /float inputs:opacity\.connect = <\/herb\/Materials\/Foliage\/Color\.outputs:a>/);
  assert.match(text, /normal3f inputs:normal\.connect = <\/herb\/Materials\/Wood\/Normal\.outputs:rgb>/);
  assert.match(text, /asset inputs:file = @\.\/herb_bark_normal\.png@\n(?:.*\n){3}\s+token inputs:sourceColorSpace = "raw"/);
  assert.doesNotMatch(usda(project({}), mesh(project({}))), /UsdUVTexture/, "untextured exports are unchanged");
  if (hasUsd) {
    const dir = mkdtempSync(join(tmpdir(), "plants-usd-textures-"));
    try {
      writeFileSync(join(dir, "herb.usda"), text);
      for (const file of files) writeFileSync(join(dir, file.name), file.bytes);
      const script = new URL("../scripts/verify-usd.py", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
      const [result] = execFileSync(python, [script, join(dir, "herb.usda")], { encoding: "utf8" }).trim().split("\n").map(line => JSON.parse(line));
      assert.deepEqual(result.errors, []);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});
