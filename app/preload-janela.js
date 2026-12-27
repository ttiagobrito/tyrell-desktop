// Moldura da janela de painel: só os quatro botões.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('janela', { acao: (a) => ipcRenderer.send('janela', a) });
