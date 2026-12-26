const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("barra", { mouse: (dentro) => ipcRenderer.send("barra-mouse", Boolean(dentro)),
  ver: (f) => ipcRenderer.on("barra-ver", (_e, sim) => f(sim)),
});
