const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("plantsEngine", {
  catalog: () => ipcRenderer.invoke("plants:catalog"),
  pf2b: (seed, season, lods, id) => ipcRenderer.invoke("plants:pf2b", seed, season, lods, id),
  dedicatedPF2B: process.argv.includes("--plants-pf2b-dedicated"),
  generate: (project, ages, backend, includeMesh) => ipcRenderer.invoke("plants:growth", project, ages, backend, includeMesh)
});
