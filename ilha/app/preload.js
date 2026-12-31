const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('ilha', {
  area: a => ipcRenderer.send('area', a),
  comando: c => ipcRenderer.send('comando', c),
  estilo: k => ipcRenderer.send('estilo', k),
  escolhas: () => ipcRenderer.invoke('escolhas'),
  silencio: s => ipcRenderer.send('silencio', s),
  aoSilencio: f => ipcRenderer.on('silencio', (_e, s) => f(s)),
  avisosWindows: () => ipcRenderer.send('avisos-windows'),
  aoEstilo: f => ipcRenderer.on('estilo', (_e, k) => f(k)),
  aoMaximo: f => ipcRenderer.on('maximo', (_e, m) => f(m)),
  foco: s => ipcRenderer.send('foco', s),
  redesWindows: () => ipcRenderer.send('redes-windows'),
  abrir: k => ipcRenderer.send('abrir', k),
  copiar: t => ipcRenderer.send('copiar', t),
  menu: () => ipcRenderer.send('menu'),
  tela: () => ipcRenderer.invoke('tela'),
  aoMouse: f => ipcRenderer.on('mouse', (_e, d) => f(d)),
  aoWindows: f => ipcRenderer.on('windows', (_e, d) => f(d))
});
