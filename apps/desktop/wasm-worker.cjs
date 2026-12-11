// Worker thread running the WebAssembly engine for the desktop app when the native Rust worker is not built.
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { createInterface } = require("node:readline");
const { workerData } = require("node:worker_threads");

const generation = import(pathToFileURL(path.join(workerData.coreDirectory, "generation.js")).href);
const reader = createInterface({ input: process.stdin });
reader.on("line", async line => {
  let id;
  try {
    const request = JSON.parse(line);
    id = request.id;
    const { wasmGenerate } = await generation;
    const result = wasmGenerate(request.project, request.ages, request.includeMesh, request.summary);
    process.stdout.write(JSON.stringify({ id, result }) + "\n");
  } catch (error) {
    process.stdout.write(JSON.stringify({ id, error: error.message }) + "\n");
  }
});
