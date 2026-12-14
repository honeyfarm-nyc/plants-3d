const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("plantsEngine", {
  pf2b: (seed, season, lods) => ipcRenderer.invoke("plants:pf2b", seed, season, lods),
  dedicatedPF2B: process.argv.includes("--plants-pf2b-dedicated"),
  generate: (project, ages, backend, includeMesh) => ipcRenderer.invoke("plants:growth", project, ages, backend, includeMesh)
});
