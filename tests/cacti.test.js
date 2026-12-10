import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { catalogue, schema } from "../src/describe.js";
import { cactusShapes, categories, formFields, presets, project } from "../src/project.js";
import { surfaceColors, surfaces } from "../src/surfaces.js";

const cli = fileURLToPath(new URL("../apps/cli/main.js", import.meta.url));

test("cactus settings validate and only show for cacti", () => {
  assert.deepEqual(Object.keys(cactusShapes), ["columnar", "globular", "pads"]);
  const cactus = project({ form: "cactus" });
  assert.deepEqual([cactus.cactusShape, cactus.ribs, cactus.ribDepth, cactus.spineLength, cactus.spineColor],
    ["columnar", 12, 0.12, 0.03, "#e6dcc0"]);
  assert.throws(() => project({ cactusShape: "star" }), error => error.field === "cactusShape");
  assert.throws(() => project({ ribs: 41 }), error => error.field === "ribs");
  assert.throws(() => project({ spineColor: "gold" }), error => error.field === "spineColor");
  assert.deepEqual(formFields.ribs, ["cactus"]);
  assert.equal(catalogue().parameters.cactusShape.flag, "--cactus-shape");
  assert.deepEqual(schema().properties.cactusShape.enum, Object.keys(cactusShapes));
  assert.equal(categories.cactus, "Cacti");
  const spines = surfaces.findIndex(surface => surface.key === "spines");
  assert.equal(surfaceColors(project({ spineColor: "#123456" }))[spines], "#123456");
});

test("CLI exports cacti with a Spines material", () => {
  const folder = mkdtempSync(join(tmpdir(), "plants-cacti-"));
  try {
    for (const preset of ["saguaro", "golden-barrel-cactus", "prickly-pear"]) {
      const output = join(folder, preset + ".obj");
      const result = spawnSync(process.execPath, [cli, "export", "--preset", preset, "--lod", "1", "--format", "obj", "--output", output, "--json"],
        { encoding: "utf8" });
      assert.equal(result.status, 0, result.stderr);
      const { stats } = JSON.parse(result.stdout);
      assert.equal(stats.leaves, 0, preset);
      assert.match(readFileSync(output, "utf8"), /^g Spines$/m, preset);
      assert.equal(presets[preset].category, "cactus");
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
