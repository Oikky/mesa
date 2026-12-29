const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("palco", {
  ver: (f) => ipcRenderer.on("palco-ver", (_e, aberto) => f(aberto)),
  abrir: () => ipcRenderer.send("palco-alternar"),
  fechar: () => ipcRenderer.send("palco-fechar"),
  miniaturas: (lista) => ipcRenderer.send("palco-miniaturas", lista),
  ir: (h) => ipcRenderer.send("palco-ir", h),
  encerrar: (h) => ipcRenderer.send("palco-encerrar", h),
});
