const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("barra", { mouse: (dentro) => ipcRenderer.send("barra-mouse", Boolean(dentro)),
  chamar: () => ipcRenderer.send("barra-chamar"),
  segurar: () => ipcRenderer.send("barra-segurar"),
  subi: () => ipcRenderer.send("barra-subi"),
  manete: (sim) => ipcRenderer.send("barra-manete", Boolean(sim)),
  ver: (f) => ipcRenderer.on("barra-ver", (_e, sim) => f(sim)),
});
