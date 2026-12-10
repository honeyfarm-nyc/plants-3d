import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { catalogue, schema } from "../src/describe.js";
import { bambooHabits, formFields, leafSources, presets, project } from "../src/project.js";

const cli = fileURLToPath(new URL("../apps/cli/main.js", import.meta.url));

test("bamboo settings validate and only show for bamboo", () => {
  assert.deepEqual(Object.keys(bambooHabits), ["clumping", "running"]);
  const bamboo = project({ form: "bamboo" });
  assert.deepEqual([bamboo.bambooHabit, bamboo.internodes, bamboo.graph.leaves], ["clumping", 14, "twigs"]);
  assert.throws(() => project({ form: "bamboo", bambooHabit: "spreading" }), error => error.field === "bambooHabit");
  assert.throws(() => project({ internodes: 1 }), error => error.field === "internodes");
  assert.deepEqual(formFields.clump, ["grass", "bamboo"]);
  assert.deepEqual(leafSources("bamboo"), ["twigs", "none"]);
  assert.equal(catalogue().parameters.bambooHabit.flag, "--bamboo-habit");
  assert.deepEqual(schema().properties.bambooHabit.enum, ["clumping", "running"]);
});

test("CLI grows bamboo culms with side branches and leaves", () => {
  const result = spawnSync(process.execPath, [cli, "inspect", "--preset", "umbrella-bamboo", "--lod", "1", "--json"], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const { stats, result: { segments } } = JSON.parse(result.stdout);
  const culms = segments.filter(segment => segment.parent === "trunk");
  assert.equal(culms.length, presets["umbrella-bamboo"].settings.branches);
  assert.ok(segments.some(segment => /^branch-\d+\/twig-\d+$/.test(segment.id)));
  assert.ok(stats.leaves > 500);
});
