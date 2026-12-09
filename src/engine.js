// The plant engine for JavaScript callers: the Rust engine compiled to WebAssembly (src/plants-engine.wasm),
// loaded once at module evaluation (top-level await) so grow() and mesh() stay synchronous.
// Algorithms live in engine/ (Rust); this file only validates input and marshals JSON.
import { loadWasmEngine } from "./engine-wasm.js";
import { project } from "./project.js";

const wasm = await loadWasmEngine();

export const engineAvailable = Boolean(wasm);

function engine() {
  if (!wasm) {
    throw new Error("The Plants 3D engine (src/plants-engine.wasm) is missing. Run npm run build:engine:wasm, or restore the file from Git.");
  }
  return wasm;
}

// Generates trees (and optionally meshes) for each maturity in `ages`. Same result shape as the native worker.
export function generate(input, ages, includeMesh = false, summary = false) {
  return engine().generate(project(input), ages, "rust", includeMesh, summary);
}

export function grow(input) {
  return generate(input, [project(input).age]).trees[0];
}

// `tree` is accepted for compatibility; the engine regenerates it from the project, which is deterministic.
export function mesh(input, _tree) {
  return generate(input, [project(input).age], true).meshes[0];
}
