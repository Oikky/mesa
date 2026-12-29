const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("barra", { mouse: (dentro) => ipcRenderer.send("barra-mouse", Boolean(dentro)),
  chamar: () => ipcRenderer.send("barra-chamar"),
  segurar: () => ipcRenderer.send("barra-segurar"),
  subi: () => ipcRenderer.send("barra-subi"),
  miniaturas: (lista) => ipcRenderer.send("barra-miniaturas", lista),
  ir: (h) => ipcRenderer.send("troca-ir", h),
  encerrar: (h) => ipcRenderer.send("troca-encerrar", h),
  manete: (sim) => ipcRenderer.send("barra-manete", Boolean(sim)),
  lugares: (lista) => ipcRenderer.send("barra-lugares", lista),
  recebe: (f) => ipcRenderer.on("barra-recebe", (_e, h) => f(h)),
  ver: (f) => ipcRenderer.on("barra-ver", (_e, sim) => f(sim)),
});
