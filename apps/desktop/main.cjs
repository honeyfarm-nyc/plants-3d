const { app, BrowserWindow } = require("electron");
const { openStudio, registerStudio } = require("./window.cjs");

app.whenReady().then(() => {
  registerStudio();
  openStudio();
  app.on("activate", () => {
    if (!BrowserWindow.getAllWindows().length) openStudio();
  });
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
