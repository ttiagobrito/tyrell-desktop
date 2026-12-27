// Ponte da janela Arquivos: listar, abrir, mostrar no Explorador e rodar um .R no console. Nada apaga nem muda arquivo.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('arquivos', {
  inicio: () => ipcRenderer.invoke('arq-inicio'),
  recentes: () => ipcRenderer.invoke('arq-recentes'),
  pasta: (p) => ipcRenderer.invoke('arq-pasta', p),
  abrir: (p) => ipcRenderer.send('arq-abrir', p),
  rodar: (p) => ipcRenderer.send('arq-rodar', p),
  mostrar: (p) => ipcRenderer.send('arq-mostrar', p),
});
