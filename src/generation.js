// Shared backend helpers for the CLI and desktop app.
// All CPU generation runs the Rust engine (native worker or WebAssembly); GPU generation arrives with #31 phase 2.
import { generate } from "./engine.js";

export function cudaFallbackWarning(_project, backend) {
  return "CUDA generation is not available yet (Rust GPU backend, #31 phase 2). Used " + backend.toUpperCase() + " on CPU.";
}

// In-process WebAssembly generation with the same result shape as the native worker.
export function wasmGenerate(state, ages, includeMesh = false, summary = false) {
  return { ...generate(state, ages, includeMesh, summary), backend: "rust-wasm" };
}
