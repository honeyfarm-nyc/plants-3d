// Client for plant engine workers: the native Rust binary or a WebAssembly worker thread.
// Both speak newline-delimited JSON: {id, project, ages, backend, includeMesh, summary} → {id, result|error}.
const { existsSync } = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");
const { Worker } = require("node:worker_threads");

const binaryName = process.platform === "win32" ? "plants-engine.exe" : "plants-engine";

// The native Rust worker: PLANTS3D_ENGINE, then a packaged copy, then a local cargo build.
function rustEnginePath() {
  // Packaged builds unpack the binary to app.asar.unpacked; a path inside app.asar exists but cannot be spawned.
  const unpacked = __dirname.replace(/app\.asar(?=[\\/])/, "app.asar.unpacked");
  const candidates = [process.env.PLANTS3D_ENGINE,
    path.join(unpacked, "../../engine/bin", binaryName),
    path.join(__dirname, "../../engine/target/release", binaryName)];
  return candidates.find(candidate => candidate && existsSync(candidate)) ?? null;
}

function rustWorker(binary = rustEnginePath()) {
  if (!binary) return failedWorker(new Error("Could not start the Plants 3D Rust worker. Build it with npm run build:engine or set PLANTS3D_ENGINE."));
  return spawnWorker(binary, [], "Rust");
}

function failedWorker(error) {
  return { failed: true, generate: () => Promise.reject(error), close() {} };
}

function spawnWorker(executable, args, label) {
  const child = spawn(executable, args, { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
  return connectWorker(child, label, () => child.kill());
}

function wasmWorker(coreDirectory) {
  const worker = new Worker(path.join(__dirname, "wasm-worker.cjs"), {
    stdin: true, stdout: true, stderr: true, workerData: { coreDirectory }
  });
  return connectWorker(worker, "WebAssembly", () => worker.terminate());
}

function connectWorker(child, label, stop) {
  const reader = createInterface({ input: child.stdout });
  const pending = new Map();
  let sequence = 0;
  let failure;
  let stderr = "";
  let closed = false;

  function fail(error) {
    if (failure) return;
    failure = error;
    for (const request of pending.values()) {
      clearTimeout(request.timer);
      request.reject(error);
    }
    pending.clear();
  }
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", chunk => { stderr = (stderr + chunk).slice(-2000); });
  child.on("error", error => fail(new Error("Could not start the Plants 3D " + label + " worker. " + error.message)));
  child.stdin.on("error", error => fail(error));
  child.on("exit", code => fail(new Error("Plants 3D " + label + " worker exited (" + code + "). " + stderr.trim())));
  reader.on("line", line => {
    let response;
    try {
      response = JSON.parse(line);
      if (!response || !Number.isInteger(response.id)) throw new Error("missing response ID");
    } catch (error) {
      fail(new Error("Invalid response from Plants 3D " + label + " worker: " + error.message));
      stop();
      return;
    }
    const request = pending.get(response.id);
    if (!request) return;
    pending.delete(response.id);
    clearTimeout(request.timer);
    if (response.error !== undefined) request.reject(new Error(response.error));
    else request.resolve(response.result);
  });

  return {
    get failed() { return Boolean(failure); },
    generate(project, ages, backend, includeMesh = false, summary = false) {
      if (failure) return Promise.reject(failure);
      if (closed) return Promise.reject(new Error("Plants 3D " + label + " worker is closed"));
      const id = ++sequence;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          fail(new Error("Plants 3D " + label + " worker timed out"));
          stop();
        }, 120000);
        pending.set(id, { resolve, reject, timer });
        // Imported images can be megabytes and the engine never reads them, so they stay out of the request.
        child.stdin.write(JSON.stringify({ id, project: { ...project, images: undefined }, ages, backend, includeMesh, summary }) + "\n");
      });
    },
    close() {
      closed = true;
      if (!child.stdin.destroyed) child.stdin.end();
    }
  };
}

module.exports = { rustWorker, rustEnginePath, wasmWorker };
