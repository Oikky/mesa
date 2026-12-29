const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("anima", {
  ouve: (f) => ipcRenderer.on("anima", (_e, d) => f(d)),
  pronta: () => ipcRenderer.send("anima-pronta"),
  feito: (n) => ipcRenderer.send("anima-feito", Number(n)),
});
