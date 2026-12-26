const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("menu", {
  ver: (f) => ipcRenderer.on("menu-ver", (_e, aberto) => f(aberto)),
  alternar: () => ipcRenderer.send("menu-alternar"),
  fechar: () => ipcRenderer.send("menu-fechar"),
});
