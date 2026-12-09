import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { project, presets } from "../src/project.js";
import { grow, mesh } from "../src/tree.js";
import { glb, exportAges } from "../src/glb.js";
import { pythonWorker } from "../apps/desktop/python-worker.cjs";

const script = fileURLToPath(new URL("../src/python/worker.py", import.meta.url));

function near(actual, expected) {
  if (typeof expected === "number") {
    assert.ok(Math.abs(actual - expected) <= 2e-11 * Math.max(1, Math.abs(expected)),
      `expected ${expected}, received ${actual}`);
  } else if (Array.isArray(expected)) {
    assert.equal(actual.length, expected.length);
    expected.forEach((value, index) => near(actual[index], value));
  } else if (expected && typeof expected === "object") {
    assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort());
    for (const key of Object.keys(expected)) near(actual[key], expected[key]);
  } else {
    assert.equal(actual, expected);
  }
}

test("the Python worker preserves tree and mesh parity with the existing engine", async t => {
  const worker = pythonWorker(script);
  t.after(() => worker.close());
  const inputs = [
    { branches: 5, leaves: 4, seed: -2147483648, bends: { trunk: [0, 0, 0] } },
    { ...presets["silver-birch"].settings, branches: 6, lod: 1, wall: 1.4, shade: 0.35,
      volumes: [
        { kind: "obstacle", min: [0.8, 0, -1], max: [2, 9, 1] },
        { kind: "shade", min: [-3, 0, -3], max: [-0.5, 8, 3], strength: 0.7 }
      ], pruned: ["branch-2"], pinned: { "branch-1": [1, 0.5, -0.3] } },
    { lod: 2, graph: { branches: "none", twigs: "trunk", leaves: "twigs" } },
    { branches: 4, twigs: 2, twigDepth: 3, spineNodes: 4, gnarl: 0.3, leaves: 3, curvature: 0.3,
      spines: { "branch-1": [[0.2, 0.1, 0], [0, -0.2, 0.1]], trunk: [[0.3, 0, 0]] },
      pruned: ["branch-2/twig-1/twig-2"], pinned: { "branch-3/twig-1/twig-1": [0.2, 0.3, 0.1] },
      volumes: [{ kind: "obstacle", min: [0.5, 0, -1], max: [2, 9, 1] }] },
    { lod: 1, twigs: 3, twigDepth: 2, spineNodes: 3, graph: { branches: "none", twigs: "trunk", leaves: "twigs" } }
  ];
  for (const input of inputs) {
    const state = project(input);
    const ages = [0, 0.53, 1];
    const response = await worker.generate(state, ages, "cpu", true);
    assert.equal(response.backend, "cpu");
    ages.forEach((age, i) => {
      const frame = { ...state, age };
      near(response.trees[i], grow(frame));
      near(response.meshes[i], mesh(frame));
    });
  }
});

test("a request error leaves the worker usable and Python meshes support growth GLB", async t => {
  const worker = pythonWorker(script);
  t.after(() => worker.close());
  const state = project({ branches: 3, leaves: 2, lod: 2 });
  await assert.rejects(worker.generate(state, [-1], "cpu"), /maturity values/);
  const ages = exportAges(state.age, "growth");
  const { meshes } = await worker.generate(state, ages, "cpu", true);
  const byAge = new Map(ages.map((age, index) => [age, meshes[index]]));
  const bytes = glb(state, { animation: "growth", meshAtAge: age => byAge.get(age) });
  assert.equal(new TextDecoder().decode(bytes.slice(0, 4)), "glTF");
});

test("CUDA foliage agrees with the CPU on supported NVIDIA hardware", {
  skip: process.env.PLANTS3D_TEST_CUDA !== "1"
}, async t => {
  const worker = pythonWorker(script);
  t.after(() => worker.close());
  const state = project({ branches: 40, leaves: 12 });
  const cpu = await worker.generate(state, [0.5, 1], "cpu", true);
  const gpu = await worker.generate(state, [0.5, 1], "cuda", true);
  assert.equal(gpu.backend, "cuda");
  assert.ok(gpu.trees[1].leaves.length > 100);
  near(gpu.trees, cpu.trees);
  near(gpu.meshes, cpu.meshes);
});
