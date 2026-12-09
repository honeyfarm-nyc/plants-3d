const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("plantsEngine", {
  generate: (project, ages, backend, includeMesh) => ipcRenderer.invoke("plants:growth", project, ages, backend, includeMesh)
});
