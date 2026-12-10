// Loads the Rust engine compiled to WebAssembly (src/plants-engine.wasm, built by `npm run build:engine:wasm`).
// Works in Node and browsers. Resolves to null when the module has not been built, and to { error } when it
// cannot be compiled or instantiated (for example a corrupt file), so callers that never generate keep working.

const wasmUrl = new URL("./plants-engine.wasm", import.meta.url);
let loading;

async function bytes() {
  if (typeof process !== "undefined" && process.versions?.node && wasmUrl.protocol === "file:") {
    const { readFile } = await import("node:fs/promises");
    try {
      return await readFile(wasmUrl);
    } catch {
      return null;
    }
  }
  const response = await fetch(wasmUrl).catch(() => null);
  return response?.ok ? response.arrayBuffer() : null;
}

export function loadWasmEngine() {
  loading ??= (async () => {
    const code = await bytes();
    if (!code) return null;
    let instance;
    try {
      ({ instance } = await WebAssembly.instantiate(code, {}));
    } catch (error) {
      return { error };
    }
    const { memory, alloc, dealloc, respond, result_len: resultLength } = instance.exports;
    const encoder = new TextEncoder(), decoder = new TextDecoder();
    let sequence = 0;
    function call(request) {
      const input = encoder.encode(JSON.stringify(request));
      const pointer = alloc(input.length);
      new Uint8Array(memory.buffer, pointer, input.length).set(input);
      const output = respond(pointer, input.length);
      const length = resultLength();
      const text = decoder.decode(new Uint8Array(memory.buffer, output, length));
      dealloc(pointer, input.length);
      dealloc(output, length);
      return JSON.parse(text);
    }
    return {
      kind: "wasm",
      generate(project, ages, backend, includeMesh = false, summary = false) {
        // Imported images can be megabytes and the engine never reads them, so they stay out of the request.
        const response = call({ id: ++sequence, project: { ...project, images: undefined }, ages, backend, includeMesh, summary });
        if (response.error !== undefined) throw new Error(response.error);
        return response.result;
      }
    };
  })();
  return loading;
}
