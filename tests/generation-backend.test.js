import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createEngine } from "../apps/cli/engine.js";
import { javascriptWorker } from "../apps/desktop/engine-worker.cjs";
import { project } from "../src/project.js";

test("CUDA requests with tropism or season generate on CPU and report the effective backend", async t => {
  const cuda = createEngine("cuda");
  const cpu = createEngine("cpu");
  t.after(() => { cuda.close(); cpu.close(); });
  for (const controls of [{ gravity: 0.7 }, { gravity: -0.5 }, { phototropism: 0.8 }, { season: "winter" }]) {
    const state = project({ branches: 3, ...controls, lightElevation: 0 });
    const ages = [0.4, 1];
    const result = await cuda.generate(state, ages, true);
    assert.notEqual(result.backend, "cuda");
    assert.deepEqual(result, await cpu.generate(state, ages, true));
    assert.ok(cuda.warnings.some(warning =>
      warning.includes(Object.keys(controls)[0]) && warning.includes(result.backend.toUpperCase())));
    assert.deepEqual(await cuda.generate(state, ages, false, true), await cpu.generate(state, ages, false, true));
  }
});

test("desktop JavaScript worker preserves gravity and light response", async t => {
  const worker = javascriptWorker(fileURLToPath(new URL("../src/", import.meta.url)));
  const engine = createEngine("js");
  t.after(() => worker.close());
  const state = project({ branches: 4, gravity: 0.7, phototropism: 0.8, lightElevation: 0 });
  const ages = [0.4, 1];
  const result = await worker.generate(state, ages, "js", true);
  assert.deepEqual(result, await engine.generate(state, ages, true));
  const neutral = await worker.generate(project({ branches: 4 }), ages, "js", false);
  assert.notDeepEqual(result.trees, neutral.trees);
});
