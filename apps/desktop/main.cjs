const { app, BrowserWindow } = require("electron");
const { openStudio, registerStudio } = require("./window.cjs");

app.whenReady().then(() => {
  registerStudio();
  if (process.argv.includes("--verify-startup")) {
    const window = openStudio(false);
    const timeout = setTimeout(() => app.exit(1), 12000);
    window.webContents.once("did-fail-load", () => app.exit(1));
    window.webContents.once("did-finish-load", async () => {
      try {
        const ready = await window.webContents.executeJavaScript(
          `new Promise(resolve => {
            const observer = new MutationObserver(check);
            function check() {
              const state = document.body.dataset.preview;
              if (state !== "ready" && state !== "error") return;
              observer.disconnect();
              resolve(state === "ready");
            }
            observer.observe(document.body, { attributes: true, attributeFilter: ["data-preview"] });
            check();
          })`
        );
        app.exit(ready ? 0 : 1);
      } catch {
        app.exit(1);
      } finally {
        clearTimeout(timeout);
      }
    });
    return;
  }
  openStudio();
  app.on("activate", () => {
    if (!BrowserWindow.getAllWindows().length) openStudio();
  });
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
