// Ponte da janela de gráficos: recebe a lista, e pede para copiar ou salvar um deles.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('graficos', {
  pronto: () => ipcRenderer.send('graf-pronto'),
  aoReceber: (fn) => ipcRenderer.on('graf-lista', (_e, l) => fn(l)),
  copiar: (nome) => ipcRenderer.invoke('graf-copiar', nome),
  salvar: (nome) => ipcRenderer.invoke('graf-salvar', nome),
});
