// Generation engines for the CLI: the Python worker (CPU or CUDA) or the built-in JavaScript engine.
import { fileURLToPath } from "node:url";
import { pythonWorker } from "../desktop/python-worker.cjs";
import { PlantsError } from "../../src/errors.js";
import { grow, mesh } from "../../src/tree.js";

export const backends = ["js", "cpu", "auto", "cuda"];

function javascriptGenerate(state, ages, includeMesh, summary) {
  const trees = ages.map(age => grow({ ...state, age }));
  if (summary) {
    return { backend: "js", frames: trees.map(tree => ({
      trunkHeight: tree.segments[0]?.end[1] ?? 0, segments: tree.segments.length, leaves: tree.leaves.length })) };
  }
  const result = { backend: "js", trees };
  if (includeMesh) result.meshes = trees.map((tree, i) => mesh({ ...state, age: ages[i] }, tree));
  return result;
}

// Returns { generate(state, ages, includeMesh, summary), warnings, close() }.
// Without an explicit Python backend, a missing Python falls back to JavaScript with a warning.
export function createEngine(backend) {
  if (backend !== undefined && !backends.includes(backend)) {
    throw new PlantsError("INVALID_PARAMETER", "Invalid generation backend", { field: "backend", allowed: backends });
  }
  const warnings = [];
  if (backend === "js") {
    return { warnings, close() {}, generate: async (...args) => javascriptGenerate(...args) };
  }
  let worker;
  let fallback = false;
  return {
    warnings,
    close() { worker?.close(); },
    async generate(state, ages, includeMesh = false, summary = false) {
      if (fallback) return javascriptGenerate(state, ages, includeMesh, summary);
      worker ??= pythonWorker(fileURLToPath(new URL("../../src/python/worker.py", import.meta.url)));
      try {
        return await worker.generate(state, ages, backend, includeMesh, summary);
      } catch (error) {
        const unavailable = /Could not start|worker exited/.test(error.message);
        if (unavailable && backend !== "cuda") {
          fallback = true;
          warnings.push("Python worker unavailable; used the JavaScript engine. " + error.message.split(". ")[0] + ".");
          return javascriptGenerate(state, ages, includeMesh, summary);
        }
        throw new PlantsError("GENERATION_FAILED", error.message, { cause: error });
      }
    }
  };
}
