const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("capsula", {
  ver: (f) => ipcRenderer.on("capsula-ver", (_e, d) => f(d)),
  cabe: (f) => ipcRenderer.on("capsula-cabe", (_e, px) => f(px)),
  largura: (px) => ipcRenderer.send("capsula-largura", Number(px)),
  janela: (a, h) => ipcRenderer.send("capsula-janela", String(a), Number(h)),
  faz: (a) => ipcRenderer.send("capsula-faz", String(a)),
});
