// Ponte do leitor: recebe o texto e devolve só cliques em link.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('leitor', {
  pronto: () => ipcRenderer.send('leitor-pronto'),
  aoReceber: (fn) => ipcRenderer.on('leitor-texto', (_e, d) => fn(d)),
  aoPedirIndice: (fn) => ipcRenderer.on('leitor-indice', () => fn()),
  link: (href) => ipcRenderer.send('leitor-link', href),
});
