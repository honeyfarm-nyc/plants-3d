const { app, BrowserWindow, ipcMain, net, protocol } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { pythonWorker, rustEnginePath, rustWorker } = require("./engine-worker.cjs");

const studioURL = "plants://studio/index.html";

const files = new Set(["/index.html", "/studio.css", "/studio.js", "/scene-controls.js", "/viewport.js", "/core/textures.js", "/core/errors.js", "/core/presets.js", "/core/season.js", "/core/engine-wasm.js", "/core/plants-engine.wasm", "/core/project.js", "/core/authoring.js", "/core/tree.js", "/core/glb.js", "/core/environment.js"]);
protocol.registerSchemesAsPrivileged([
  { scheme: "plants", privileges: { standard: true, secure: true, supportFetchAPI: true } }
]);

function registerStudio() {
  const validator = import(pathToFileURL(path.join(__dirname, "../../dist/core/project.js")).href);
  const workers = {};
  ipcMain.handle("plants:growth", async (event, input, ages, backend, includeMesh) => {
    if (event.senderFrame?.url !== studioURL) throw new Error("Plants 3D editor required");
    if (!Array.isArray(ages) || ages.length < 1 || ages.length > 120 ||
        ages.some(age => !Number.isFinite(age) || age < 0 || age > 1)) {
      throw new Error("Expected between 1 and 120 maturity values");
    }
    if (backend !== undefined && !["auto", "cpu", "cuda"].includes(backend)) {
      throw new Error("Invalid generation backend");
    }
    const { project } = await validator;
    const validated = project(input);
    // Rust for CPU work; the CuPy Python worker only for CUDA (or when the Rust worker is missing).
    const kind = backend === "cuda" || !rustEnginePath() ? "python" : "rust";
    if (!workers[kind] || workers[kind].failed) {
      workers[kind] = kind === "rust" ? rustWorker() : pythonWorker(path.join(__dirname, "../../src/python/worker.py"));
    }
    return workers[kind].generate(validated, ages, kind === "rust" ? "rust" : backend, includeMesh === true);
  });
  app.once("before-quit", () => Object.values(workers).forEach(worker => worker.close()));
  protocol.handle("plants", request => {
    const url = new URL(request.url);
    if (url.hostname !== "studio" || !files.has(url.pathname)) {
      return new Response(null, { status: 404 });
    }
    return net.fetch(pathToFileURL(path.join(__dirname, "../../dist", url.pathname.slice(1))).href);
  });
}

function openStudio(show = true) {
  const window = new BrowserWindow({
    show,
    width: 1440,
    height: 900,
    minWidth: 720,
    minHeight: 520,
    backgroundColor: "#151b19",
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false,
      preload: path.join(__dirname, "preload.cjs") }
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", event => event.preventDefault());
  window.loadURL(studioURL);
  return window;
}


module.exports = { openStudio, registerStudio };
