import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { catalogue, schema } from "../src/describe.js";
import { formFields, forms, frondTypes, leafSources, presets, project } from "../src/project.js";

const cli = fileURLToPath(new URL("../apps/cli/main.js", import.meta.url));

test("palm settings validate and only show for palms", () => {
  assert.ok(forms.palm);
  assert.deepEqual(Object.keys(frondTypes), ["pinnate", "fan"]);
  const palm = project({ form: "palm", stemDiameter: 0.4 });
  assert.deepEqual([palm.frondType, palm.frondLength, palm.stemDiameter], ["pinnate", 3, 0.4]);
  assert.throws(() => project({ form: "palm", frondType: "feather" }), error => error.field === "frondType");
  assert.throws(() => project({ frondLength: 20 }), error => error.field === "frondLength");
  assert.deepEqual([formFields.frondType, formFields.frondLength], [["palm"], ["palm"]]);
  assert.deepEqual(leafSources("palm"), ["branches", "all", "none"]);
  assert.deepEqual(schema().properties.frondType.enum, ["pinnate", "fan"]);
  assert.equal(catalogue().parameters.frondType.flag, "--frond-type");
  assert.equal(presets["mexican-fan-palm"].settings.frondType, "fan");
});

test("CLI grows both palm types with fruit at the crown", () => {
  for (const preset of ["coconut-palm", "mexican-fan-palm"]) {
    const result = spawnSync(process.execPath, [cli, "inspect", "--preset", preset, "--lod", "1", "--json"], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    const { stats, result: { segments } } = JSON.parse(result.stdout);
    assert.equal(segments.filter(segment => segment.parent === "trunk").length, presets[preset].settings.branches, preset);
    assert.ok(stats.leaves > 100, preset);
    assert.equal(stats.fruit, preset === "coconut-palm" ? 6 : 0);
  }
});
