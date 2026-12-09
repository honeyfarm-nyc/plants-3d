import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createEngine } from "../apps/cli/engine.js";
import { wasmWorker } from "../apps/desktop/engine-worker.cjs";
import { project } from "../src/project.js";

test("CUDA requests run the Rust engine on CPU and say so until the GPU backend lands", async t => {
  const cuda = createEngine("cuda");
  const cpu = createEngine("cpu");
  t.after(() => { cuda.close(); cpu.close(); });
  for (const controls of [{}, { gravity: 0.7 }, { phototropism: 0.8 }, { season: "winter" }]) {
    const state = project({ branches: 3, ...controls, lightElevation: 0 });
    const ages = [0.4, 1];
    const result = await cuda.generate(state, ages, true);
    assert.ok(["rust", "rust-wasm"].includes(result.backend));
    assert.deepEqual(result, await cpu.generate(state, ages, true));
    assert.ok(cuda.warnings.some(warning => warning.includes("CUDA") && warning.includes(result.backend.toUpperCase())));
  }
});

test("the desktop WebAssembly worker thread matches in-process generation", async t => {
  const worker = wasmWorker(fileURLToPath(new URL("../src/", import.meta.url)));
  const engine = createEngine("js");
  t.after(() => worker.close());
  const state = project({ branches: 4, gravity: 0.7, phototropism: 0.8, lightElevation: 0, season: "autumn" });
  const ages = [0.4, 1];
  const result = await worker.generate(state, ages, "wasm", true);
  assert.equal(result.backend, "rust-wasm");
  assert.deepEqual(result, await engine.generate(state, ages, true));
  const neutral = await worker.generate(project({ branches: 4 }), ages, "wasm", false);
  assert.notDeepEqual(result.trees, neutral.trees);
});
