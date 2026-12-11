// Generation engines for the CLI, MCP server, and spec runner. Everything runs the Rust engine:
// the native worker when built (fastest), otherwise the committed WebAssembly module in process.
// `cuda` and GPU work arrive with the Rust GPU backend (#31 phase 2); until then they run on CPU with a warning.
import { rustEnginePath, rustWorker } from "../desktop/engine-worker.cjs";
import { engineAvailable, engineError } from "../../src/engine.js";
import { PlantsError } from "../../src/errors.js";
import { cudaFallbackWarning, wasmGenerate } from "../../src/generation.js";
import { decodeResult } from "../../src/mesh-frame.js";

// `js` is kept for compatibility and means the in-process WebAssembly engine (no worker process).
export const backends = ["rust", "js", "cpu", "auto", "cuda"];

const nativeDisabled = () => process.env.PLANTS3D_ENGINE === "none";
const failed = error => new PlantsError("GENERATION_FAILED", error.message, { cause: error });

function wasmEngine() {
  if (!engineAvailable) {
    throw new PlantsError("GENERATION_FAILED", engineError);
  }
  return { close() {}, generate: async (state, ages, includeMesh, summary) => wasmGenerate(state, ages, includeMesh, summary) };
}

// Returns { generate(state, ages, includeMesh, summary), warnings, close() }.
export function createEngine(backend) {
  if (backend !== undefined && !backends.includes(backend)) {
    throw new PlantsError("INVALID_PARAMETER", "Invalid generation backend", { field: "backend", allowed: backends });
  }
  const warnings = [];
  let chosen;
  function choose() {
    if (backend !== "js" && !nativeDisabled() && rustEnginePath()) {
      const worker = rustWorker();
      return { close: () => worker.close(), async generate(state, ages, includeMesh, summary) {
        const { frameBuffer, ...result } = await worker.generate(state, ages, "rust", includeMesh, summary);
        return decodeResult(result, frameBuffer);
      } };
    }
    if (backend !== "js") warnings.push("Native Rust engine not built; used WebAssembly (slower). Run npm run build:engine for the native engine.");
    return wasmEngine();
  }
  return {
    warnings,
    close() { chosen?.close(); },
    async generate(state, ages, includeMesh = false, summary = false) {
      chosen ??= choose();
      try {
        const result = await chosen.generate(state, ages, includeMesh, summary);
        if (backend === "cuda") {
          const warning = cudaFallbackWarning(state, result.backend);
          if (!warnings.includes(warning)) warnings.push(warning);
        }
        return result;
      } catch (error) {
        throw error instanceof PlantsError ? error : failed(error);
      }
    }
  };
}
