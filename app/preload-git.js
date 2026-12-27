// Ponte da janela Git: ler, marcar, desmarcar, commit e push. O repositório vai pelo número; o arquivo, só se estiver no último estado lido.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('repositorio', {
  lista: () => ipcRenderer.invoke('git-lista'),
  estado: (r) => ipcRenderer.invoke('git-estado', r),
  historico: (r) => ipcRenderer.invoke('git-historico', r),
  diferenca: (r, item) => ipcRenderer.invoke('git-diferenca', r, item),
  commit: (r, id) => ipcRenderer.invoke('git-commit', r, id),
  marcar: (r, itens) => ipcRenderer.invoke('git-marcar', r, itens, true),
  desmarcar: (r, itens) => ipcRenderer.invoke('git-marcar', r, itens, false),
  gravar: (r, mensagem) => ipcRenderer.invoke('git-gravar', r, mensagem),
  enviar: (r) => ipcRenderer.invoke('git-enviar', r),
  abrir: (r, item) => ipcRenderer.send('git-abrir', r, item),
});
