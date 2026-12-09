// Generation engines for the CLI, MCP server, and spec runner.
// Default order: native Rust worker → Rust WebAssembly → JavaScript (with a warning).
// `cuda` uses the CuPy Python worker until the Rust GPU backend lands (issue #31, phase 2).
import { fileURLToPath } from "node:url";
import { pythonWorker, rustEnginePath, rustWorker } from "../desktop/engine-worker.cjs";
import { loadWasmEngine } from "../../src/engine-wasm.js";
import { PlantsError } from "../../src/errors.js";
import { grow, mesh } from "../../src/tree.js";

export const backends = ["rust", "js", "cpu", "auto", "cuda"];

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

const rustDisabled = () => process.env.PLANTS3D_ENGINE === "none";
const failed = error => new PlantsError("GENERATION_FAILED", error.message, { cause: error });

// Returns { generate(state, ages, includeMesh, summary), warnings, close() }.
export function createEngine(backend) {
  if (backend !== undefined && !backends.includes(backend)) {
    throw new PlantsError("INVALID_PARAMETER", "Invalid generation backend", { field: "backend", allowed: backends });
  }
  const warnings = [];
  if (backend === "js") return { warnings, close() {}, generate: async (...args) => javascriptGenerate(...args) };

  if (backend === "cuda") {
    let worker;
    return {
      warnings,
      close() { worker?.close(); },
      async generate(state, ages, includeMesh = false, summary = false) {
        if ((state.gravity || state.phototropism || state.season) && !warnings.some(w => w.startsWith("CUDA"))) {
          warnings.push("CUDA backend ignores gravity, phototropism, and seasons until the Rust GPU backend lands (#31); use the default backend for them.");
        }
        worker ??= pythonWorker(fileURLToPath(new URL("../../src/python/worker.py", import.meta.url)));
        try {
          return await worker.generate(state, ages, "cuda", includeMesh, summary);
        } catch (error) {
          throw failed(error);
        }
      }
    };
  }

  // rust, cpu, auto, or default.
  let chosen;
  async function choose() {
    if (!rustDisabled() && rustEnginePath()) {
      const worker = rustWorker();
      return { close: () => worker.close(), generate: (...args) => worker.generate(...args) };
    }
    const wasm = rustDisabled() ? null : await loadWasmEngine();
    if (wasm) {
      return { close() {}, generate: async (...args) => ({ ...wasm.generate(...args), backend: "rust-wasm" }) };
    }
    if (backend === "rust") {
      throw new PlantsError("GENERATION_FAILED", "The Rust engine is not built. Run npm run build:engine (native) or npm run build:engine:wasm.");
    }
    warnings.push("Rust engine not built; used the JavaScript engine. Run npm run build:engine for the native engine.");
    return { close() {}, generate: async (state, ages, _backend, includeMesh, summary) =>
      javascriptGenerate(state, ages, includeMesh, summary) };
  }
  return {
    warnings,
    close() { chosen?.then(engine => engine.close(), () => {}); },
    async generate(state, ages, includeMesh = false, summary = false) {
      chosen ??= choose();
      const engine = await chosen;
      try {
        return await engine.generate(state, ages, "rust", includeMesh, summary);
      } catch (error) {
        throw error instanceof PlantsError ? error : failed(error);
      }
    }
  };
}
