// Ponte do terminal: teclas para lá, texto para cá. Nada de Node na página.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('term', {
  pronto: (c, l) => ipcRenderer.send('term-pronto', c, l),
  aoReceber: (fn) => ipcRenderer.on('term-dados', (_e, d) => fn(d)),
  aoColar: (fn) => ipcRenderer.on('term-colado', (_e, t) => fn(t)),
  aoLimpar: (fn) => ipcRenderer.on('term-limpar', () => fn()),
  teclas: (t) => ipcRenderer.send('term-teclas', t),
  tamanho: (c, l) => ipcRenderer.send('term-tamanho', c, l),
  colar: () => ipcRenderer.invoke('term-colar'),
  copiar: (t) => ipcRenderer.send('term-copiar', t),
  link: (u) => ipcRenderer.send('term-link', u),
});
