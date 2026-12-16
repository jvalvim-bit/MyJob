// Única ligação entre a janela e o programa: avisa quando algo mudou. O resto passa por fetch('/api/...').
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('programa', {
  aoMudar: (f) => ipcRenderer.on('mudou', () => f()),
  aoIr: (f) => ipcRenderer.on('ir', (_, pagina) => f(String(pagina))),
});
