// Biblioteca, do lado do processo principal: cuida do processo que lê os PDFs,
// responde à janela Livros e ao leitor, e guarda a página em que se parou.
'use strict';

const { app, ipcMain, powerMonitor, shell, utilityProcess } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const B = require('./biblioteca.js');
const janela = require('./janela.js');

const MINUTO = 60_000;
/** Abrir a janela Livros só relê as pastas se a última leitura tem mais que isto. */
const DESCANSO = 10 * MINUTO;
const INTERVALO = 6 * 60 * MINUTO;
const MAX_LEITURAS = 300;

/** { banco, leituras, pastas, abrirPdf(caminho, { pagina, busca, nome }), indexar } */
let o = null;
let db = null;
let cfg = null;
let itens = new Map();
let andamento = null;
let processo = null;
let falha = null;
let terminou = 0;

const banco = () => (db ??= B.abrirBanco(o.banco));

// ---------- Página em que se parou ----------

/** { caminho em minúsculas: { pagina, quando } } */
let lidas = null;
function leituras() {
  if (lidas) return lidas;
  try {
    lidas = JSON.parse(fs.readFileSync(o.leituras, 'utf8'));
  } catch {
    lidas = {};
  }
  return lidas;
}
const ondeParou = (caminho) => leituras()[caminho.toLowerCase()]?.pagina || null;
function guardarPagina(caminho, pagina) {
  const novas = { ...leituras(), [caminho.toLowerCase()]: { pagina, quando: Date.now() } };
  lidas = Object.fromEntries(Object.entries(novas).sort((a, b) => b[1].quando - a[1].quando).slice(0, MAX_LEITURAS));
  fs.writeFileSync(o.leituras, JSON.stringify(lidas));
}

// ---------- Índice ----------

const daJanela = () => janela.grupo.find((w) => w.tipo === 'biblioteca' && !w.isDestroyed());
function avisar(a) {
  andamento = a;
  const w = daJanela();
  if (w && !w.pagina.isDestroyed()) w.pagina.send('bib-andamento', a);
}

/** Relê as pastas num processo à parte. Se já há um lendo, não faz nada. */
function comecar() {
  if (!o.indexar || processo) return;
  const p = utilityProcess.fork(path.join(__dirname, 'biblioteca-indice.js'), [], { serviceName: 'Tyrell: leitura dos PDFs', stdio: 'ignore' });
  processo = p;
  falha = null;
  p.on('message', (m) => {
    if (m.tipo === 'andamento') avisar({ fase: m.fase, feitos: m.feitos, total: m.total, nome: m.nome });
    else if (m.tipo === 'fim') falha = m.erro;
  });
  p.on('exit', (codigo) => {
    processo = null;
    terminou = Date.now();
    if (codigo && !falha) falha = `o processo de leitura caiu (código ${codigo})`;
    if (falha) console.error('biblioteca:', falha);
    avisar(falha ? { fase: 'erro', nome: falha } : null);
  });
  p.postMessage({ tipo: 'comecar', banco: o.banco, pastas: o.pastas, casa: app.getPath('home'), imagens: true, naTomada: !powerMonitor.isOnBatteryPower() });
}

/** Livros do índice, com a pasta de origem para o filtro. Guarda por id para abrir depois. */
function listar() {
  cfg ??= B.lerPastas(o.pastas, app.getPath('home'));
  const l = B.lista(banco()).map((x) => {
    const raiz = B.raizDe(x.caminho, cfg) || path.win32.dirname(x.caminho);
    return { ...x, pasta: path.win32.basename(raiz), onde: path.win32.relative(path.win32.dirname(raiz), x.caminho) };
  });
  itens = new Map(l.map((x) => [x.id, x]));
  return l;
}

function tudo() {
  const livros = listar();
  const porCaminho = new Map(livros.flatMap((l) => [l.caminho, ...l.outros].map((c) => [c.toLowerCase(), l.id])));
  const vistos = new Set();
  const parei = Object.entries(leituras())
    .sort((a, b) => b[1].quando - a[1].quando)
    .map(([c, x]) => ({ id: porCaminho.get(c), pagina: x.pagina }))
    .filter((x) => x.id !== undefined && !vistos.has(x.id) && vistos.add(x.id));
  return { livros: livros.map(({ outros, ...l }) => ({ ...l, copias: outros.length })), leituras: parei, andamento };
}

// ---------- Janela Livros ----------

const ehDaBiblioteca = (e) => janela.grupo.some((w) => w.tipo === 'biblioteca' && w.pagina === e.sender);
const texto = (t) => (typeof t === 'string' ? t.slice(0, 300) : '');
const pagina = (n) => (Number.isInteger(n) && n > 0 ? n : null);

function configurar(opcoes) {
  o = opcoes;
  ipcMain.handle('bib-inicio', (e) => (ehDaBiblioteca(e) ? tudo() : null));
  ipcMain.handle('bib-buscar', (e, t, ids) => {
    if (!ehDaBiblioteca(e)) return null;
    const r = B.buscar(banco(), texto(t), { ids: Array.isArray(ids) ? ids.filter(Number.isInteger) : null });
    return { ...r, titulos: B.porTitulo([...itens.values()], texto(t)).map((l) => l.id) };
  });
  ipcMain.handle('bib-trechos', (e, id, t) => (ehDaBiblioteca(e) && pagina(id) ? B.trechosDe(banco(), id, texto(t)) : null));
  ipcMain.on('bib-abrir', (e, id, p, t) => {
    const l = ehDaBiblioteca(e) && itens.get(id);
    if (l) o.abrirPdf(existente(l), { pagina: pagina(p), busca: texto(t), nome: l.titulo });
  });
  ipcMain.on('bib-mostrar', (e, id) => {
    const l = ehDaBiblioteca(e) && itens.get(id);
    if (l) shell.showItemInFolder(existente(l));
  });
  if (!o.indexar) return;
  setTimeout(comecar, 45_000);
  setInterval(comecar, INTERVALO);
  powerMonitor.on('on-ac', () => (processo ? processo.postMessage({ tipo: 'energia', naTomada: true }) : comecar()));
  powerMonitor.on('on-battery', () => processo?.postMessage({ tipo: 'energia', naTomada: false }));
}

/** Se a cópia principal saiu do lugar, usa outra do mesmo arquivo. */
const existente = (l) => [l.caminho, ...l.outros].find((c) => fs.existsSync(c)) || l.caminho;

/** Para o lançador: os livros com aquelas palavras no título ou no nome do arquivo. */
function procurar(t) {
  try {
    if (!itens.size) listar();
    return B.porTitulo([...itens.values()], texto(t)).map((l) => ({ id: l.id, nome: l.titulo, onde: l.pasta, caminhos: [l.caminho, ...l.outros] }));
  } catch {
    return []; // sem índice ainda
  }
}
function abrirLivro(id) {
  const l = itens.get(id);
  if (l) o.abrirPdf(existente(l), { nome: l.titulo });
}

function abrir(mostrar, busca = '') {
  if (Date.now() - terminou > DESCANSO) comecar();
  return janela.abrirBiblioteca({ mostrar, busca });
}

/** Páginas do PDF que têm o texto, ou null se ele não está no índice. */
function achar(caminho, t) {
  try {
    const id = B.livroDe(banco(), caminho);
    return id === null ? null : B.paginasCom(banco(), id, texto(t));
  } catch {
    return null;
  }
}

function letras(caminho) {
  try {
    const id = B.livroDe(banco(), caminho);
    return id === null ? null : B.letrasDe(banco(), id);
  } catch {
    return null;
  }
}

/** Abre o índice na partida. Falso: ainda não há índice, ou ele não abriu. */
function aquecer() {
  try {
    return listar().length > 0;
  } catch {
    return false;
  }
}

module.exports = { abrir, abrirLivro, achar, aquecer, configurar, guardarPagina, letras, ondeParou, procurar };
