const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('ilha', {
  area: a => ipcRenderer.send('area', a),
  comando: c => ipcRenderer.send('comando', c),
  tela: () => ipcRenderer.invoke('tela'),
  aoMouse: f => ipcRenderer.on('mouse', (_e, d) => f(d)),
  aoWindows: f => ipcRenderer.on('windows', (_e, d) => f(d))
});
