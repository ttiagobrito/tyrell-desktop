// Ponte do leitor de PDF: lê pedaços do arquivo aberto nesta janela, e só dele.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('livro', {
  /** { tamanho, pagina, busca, escuro } ou { erro } */
  inicio: () => ipcRenderer.invoke('livro-inicio'),
  ler: (inicio, fim) => ipcRenderer.invoke('livro-ler', inicio, fim),
  /** Páginas que têm o texto, pelo índice; null se o arquivo não está nele. */
  achar: (texto) => ipcRenderer.invoke('livro-achar', texto),
  pagina: (n) => ipcRenderer.send('livro-pagina', n),
  aoPedir: (fn) => ipcRenderer.on('livro-pedido', (_e, oQue, valor) => fn(oQue, valor)),
});
