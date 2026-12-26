const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("palco", {
  ver: (f) => ipcRenderer.on("palco-ver", (_e, aberto) => f(aberto)),
  abrir: () => ipcRenderer.send("palco-alternar"),
  fechar: () => ipcRenderer.send("palco-fechar"),
  miniatura: (h, area) => ipcRenderer.send("palco-miniatura", h, area),
  ir: (h) => ipcRenderer.send("palco-ir", h),
  encerrar: (h) => ipcRenderer.send("palco-encerrar", h),
});
