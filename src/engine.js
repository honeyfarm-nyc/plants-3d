// The plant engine for JavaScript callers: the Rust engine compiled to WebAssembly (src/plants-engine.wasm),
// loaded once at module evaluation (top-level await) so grow() and mesh() stay synchronous.
// Algorithms live in engine/ (Rust); this file only validates input and marshals JSON.
import { loadWasmEngine } from "./engine-wasm.js";
import { project } from "./project.js";

// Never throws here: a missing or corrupt module must not stop commands that do not generate
// (describe, schema, native-engine runs). The failure is reported when the WebAssembly engine is used.
const loaded = await loadWasmEngine().catch(error => ({ error }));
const wasm = loaded && !loaded.error ? loaded : null;

export const engineAvailable = Boolean(wasm);

// Why the WebAssembly engine is unavailable, or null when it loaded.
export const engineError = wasm ? null : loaded?.error
  ? `The Plants 3D engine (src/plants-engine.wasm) could not be loaded: ${loaded.error.message}. Restore it from Git or run npm run build:engine:wasm.`
  : "The Plants 3D engine (src/plants-engine.wasm) is missing. Restore it from Git or run npm run build:engine:wasm.";

function engine() {
  if (!wasm) throw new Error(engineError);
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
