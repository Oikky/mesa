const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("barra", { mouse: (dentro) => ipcRenderer.send("barra-mouse", Boolean(dentro)),
  chamar: () => ipcRenderer.send("barra-chamar"),
  ver: (f) => ipcRenderer.on("barra-ver", (_e, sim) => f(sim)),
});
