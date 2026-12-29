const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("troca", {
  ver: (f) => ipcRenderer.on("troca-ver", (_e, aberto) => f(aberto)),
  abrir: () => ipcRenderer.send("troca-alternar"),
  fechar: () => ipcRenderer.send("troca-fechar"),
  miniaturas: (lista) => ipcRenderer.send("troca-miniaturas", lista),
  ir: (h) => ipcRenderer.send("troca-ir", h),
  encerrar: (h) => ipcRenderer.send("troca-encerrar", h),
});
