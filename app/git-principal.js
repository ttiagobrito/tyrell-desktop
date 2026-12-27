// A ponta da janela Git no processo principal: confere quem pede e o que pede, e chama o git.js.
'use strict';

const { ipcMain } = require('electron');
const path = require('node:path');
const G = require('./git.js');

let o = { programa: null, docs: null, principal: null, ehDoGit: () => false, abrirArquivo: () => {} };
/** Repositórios da última lista, com o último estado lido de cada um. */
let repos = [];
const chave = (x) => `${x.grupo}\n${x.letra}\n${x.caminho}`;

function configurar(opcoes) {
  o = { ...o, ...opcoes };
}
const repoDe = (e, n) => (o.ehDoGit(e) && Number.isInteger(n) ? repos[n] : null) || null;
/** Os itens pedidos que estão mesmo no último estado, como o Git os deu. */
const conhecidos = (r, itens) => (Array.isArray(itens) ? itens : []).flatMap((x) => (x && r.itens.get(chave(x))) || []);
const curto = ({ ok, erro, saida }) => ({ ok, texto: (ok ? saida : erro || saida || 'O Git não disse o motivo.').trim().slice(-4000) });

/** Uma mudança por vez em cada repositório. */
function emFila(r, fn) {
  const vez = r.fila.then(fn);
  r.fila = vez.catch(() => {});
  return vez;
}

ipcMain.handle('git-lista', (e) => {
  if (!o.ehDoGit(e)) return [];
  const antes = repos;
  repos = G.acharRepos(o.docs).map((r) => antes.find((x) => x.caminho === r.caminho) || { ...r, git: G.abrirRepo(o.programa, r.caminho), itens: new Map(), fila: Promise.resolve() });
  return repos.map(({ nome, caminho }) => ({ nome, caminho, principal: caminho === o.principal }));
});
ipcMain.handle('git-estado', async (e, n) => {
  const r = repoDe(e, n);
  if (!r) return { erro: 'Repositório desconhecido.' };
  const s = await r.git.estado();
  if (!s.erro) r.itens = new Map(s.itens.map((x) => [chave(x), x]));
  return s;
});
ipcMain.handle('git-historico', (e, n) => repoDe(e, n)?.git.historico() ?? []);
ipcMain.handle('git-diferenca', (e, n, item) => {
  const r = repoDe(e, n);
  const [x] = r ? conhecidos(r, [item]) : [];
  return x ? r.git.diferenca(x) : '';
});
ipcMain.handle('git-commit', (e, n, id) => repoDe(e, n)?.git.commit(id) ?? '');
ipcMain.handle('git-marcar', (e, n, itens, sim) => {
  const r = repoDe(e, n);
  const certos = r ? conhecidos(r, itens).filter((x) => x.grupo === (sim ? 'mudou' : 'marcado')) : [];
  if (!certos.length) return { ok: false, texto: 'A lista mudou. Tente de novo.' };
  return emFila(r, () => (sim ? r.git.marcar(certos) : r.git.desmarcar(certos))).then(curto);
});
ipcMain.handle('git-gravar', (e, n, mensagem) => {
  const r = repoDe(e, n);
  if (!r || typeof mensagem !== 'string' || !mensagem.trim()) return { ok: false, texto: 'Falta a mensagem.' };
  return emFila(r, () => r.git.gravar(mensagem)).then(curto);
});
ipcMain.handle('git-enviar', (e, n) => {
  const r = repoDe(e, n);
  return r ? emFila(r, () => r.git.enviar()).then(curto) : { ok: false, texto: 'Repositório desconhecido.' };
});
ipcMain.on('git-abrir', (e, n, item) => {
  const r = repoDe(e, n);
  const [x] = r ? conhecidos(r, [item]) : [];
  if (x) o.abrirArquivo(path.join(r.caminho, x.caminho));
});

module.exports = { configurar };
