// Ponte da janela Livros: consultar o índice e abrir um PDF na página. Nada altera arquivo.
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('biblioteca', {
  /** { livros, leituras, andamento } */
  inicio: () => ipcRenderer.invoke('bib-inicio'),
  /** { titulos: [id], livros: [{ id, n, paginas }], total, maisLivros } */
  buscar: (texto, ids) => ipcRenderer.invoke('bib-buscar', texto, ids),
  trechos: (id, texto) => ipcRenderer.invoke('bib-trechos', id, texto),
  abrir: (id, pagina, busca) => ipcRenderer.send('bib-abrir', id, pagina, busca),
  mostrar: (id) => ipcRenderer.send('bib-mostrar', id),
  /** Busca pedida pelo lançador, com a janela já aberta. */
  aoPedir: (fn) => ipcRenderer.on('bib-pedido', (_e, t) => fn(t)),
  aoAndar: (fn) => ipcRenderer.on('bib-andamento', (_e, a) => fn(a)),
});
