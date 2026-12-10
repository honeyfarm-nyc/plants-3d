import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { packLibrary } from "../scripts/pack-library.js";

const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const run = (args, cwd) => execFileSync(npm, args, { cwd, encoding: "utf8", shell: process.platform === "win32" });

test("the npm package installs on its own and exposes only the public API", { timeout: 120000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "plants-library-"));
  try {
    const { out } = await packLibrary(join(dir, "library"));
    const manifest = JSON.parse(readFileSync(join(out, "package.json"), "utf8"));
    assert.equal(manifest.name, "@honeyfarm-nyc/plants-3d");
    assert.equal(manifest.dependencies, undefined, "the package has no runtime dependencies");
    run(["pack", "--silent", "--pack-destination", dir], out);
    const tarball = readdirSync(dir).find(name => name.endsWith(".tgz"));
    const app = join(dir, "app");
    mkdirSync(app);
    writeFileSync(join(app, "package.json"), JSON.stringify({ name: "consumer", private: true, type: "module" }));
    run(["install", "--silent", "--no-audit", "--no-fund", join(dir, tarball)], app);
    writeFileSync(join(app, "use.mjs"), `
      import * as plants from "@honeyfarm-nyc/plants-3d";
      const plant = plants.applyPreset(plants.project({ seed: 3, lod: 2 }), "english-oak");
      const glb = plants.glb(plant);
      const internal = await import("@honeyfarm-nyc/plants-3d/src/tree.js").then(() => "importable", error => error.code);
      let error;
      try { plants.project({ height: -1 }); } catch (caught) { error = caught; }
      console.log(JSON.stringify({
        exports: Object.keys(plants).sort(), engine: plants.engineAvailable,
        magic: new TextDecoder().decode(glb.subarray(0, 4)), objLines: plants.obj(plant).split("\\n").length,
        error: [error instanceof plants.PlantsError, error.code, error.field], internal
      }));`);
    const result = JSON.parse(execFileSync(process.execPath, ["use.mjs"], { cwd: app, encoding: "utf8" }));
    assert.equal(result.engine, true);
    assert.equal(result.magic, "glTF");
    assert.ok(result.objLines > 100);
    assert.deepEqual(result.error, [true, "INVALID_PARAMETER", "height"]);
    assert.equal(result.internal, "ERR_PACKAGE_PATH_NOT_EXPORTED");
    for (const name of ["project", "applyPreset", "presets", "grow", "mesh", "generate", "glb", "glbScene", "obj", "mtl",
      "renderPreview", "catalogue", "schema", "PlantsError"]) assert.ok(result.exports.includes(name), name);
    for (const name of ["editHistory", "loadWasmEngine", "wasmGenerate"]) assert.ok(!result.exports.includes(name), name);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the library README documents every public export", async () => {
  const plants = await import("../src/index.js");
  const readme = readFileSync(new URL("../docs/library.md", import.meta.url), "utf8");
  for (const name of Object.keys(plants)) assert.match(readme, new RegExp("`" + name + "\\b"), name);
});
