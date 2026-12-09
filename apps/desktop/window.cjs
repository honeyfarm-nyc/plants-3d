const { BrowserWindow, net, protocol } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const files = new Set(["/index.html", "/studio.css", "/studio.js", "/scene-controls.js", "/core/project.js", "/core/authoring.js", "/core/tree.js", "/core/glb.js", "/core/environment.js"]);
protocol.registerSchemesAsPrivileged([
  { scheme: "plants", privileges: { standard: true, secure: true, supportFetchAPI: true } }
]);

function registerStudio() {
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
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false }
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", event => event.preventDefault());
  window.loadURL("plants://studio/index.html");
  return window;
}


module.exports = { openStudio, registerStudio };
