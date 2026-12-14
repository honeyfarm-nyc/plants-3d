const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("plantsEngine", {
  pf2b: seed => ipcRenderer.invoke("plants:pf2b", seed),
  dedicatedPF2B: process.argv.includes("--plants-pf2b-dedicated"),
  generate: (project, ages, backend, includeMesh) => ipcRenderer.invoke("plants:growth", project, ages, backend, includeMesh)
});
