// Ponte da abertura: o progresso para lá, o pedido de fechar para cá.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('abertura', {
  quadro: () => ipcRenderer.invoke('abertura-quadro'),
  aoMudar: (fn) => ipcRenderer.on('abertura', (_e, q) => fn(q)),
  fechar: () => ipcRenderer.send('abertura-fechar'),
});
