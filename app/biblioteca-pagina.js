// Janela Livros. Sem nada digitado: o que se está lendo e a lista toda. Digitando:
// títulos que batem e, abaixo, as páginas em que a palavra aparece.
'use strict';

const A = window.biblioteca;
const X = window.Achados;
const $ = (id) => document.getElementById(id);
let livros = [];
let porId = new Map();
let leituras = [];
let filtro = { tipo: '', pasta: '' };
/** O que está na tela e pode ser escolhido: [{ e: elemento, abrir() }]. */
let linhas = [];
let atual = 0;
let vez = 0;
let andamento = null;

const el = (tag, props, ...filhos) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...filhos.filter((f) => f !== null && f !== undefined));
  return e;
};
const mil = (n) => n.toLocaleString('pt-BR');
const serve = (l) => (!filtro.tipo || l.tipo === filtro.tipo) && (!filtro.pasta || l.pasta === filtro.pasta);
const SITUACAO = { digitalizado: 'só imagem', nuvem: 'na nuvem', senha: 'com senha', erro: 'não abre' };
const PORQUE = { digitalizado: 'PDF digitalizado: o texto ainda não foi reconhecido, então a busca não o enxerga', nuvem: 'Está só no OneDrive: baixa quando você abrir', senha: 'Pede senha', erro: 'Arquivo vazio ou estragado' };

function escolher(i, rolar = true) {
  atual = Math.max(0, Math.min(i, linhas.length - 1));
  linhas.forEach((l, n) => l.e.setAttribute('aria-selected', String(n === atual)));
  if (linhas[atual] && rolar) linhas[atual].e.scrollIntoView({ block: 'nearest' });
}

function linha(classe, abrir, ...filhos) {
  const e = el('div', { className: `item ${classe}`, role: 'option' }, ...filhos);
  const l = { e, abrir };
  e.addEventListener('click', () => {
    escolher(linhas.indexOf(l), false);
    abrir();
  });
  return l;
}

/** Linha de um livro. `direita`: o que vai no fim (páginas, ou quantas páginas têm a palavra). */
function linhaLivro(l, { direita, abrir, classe = 'livro' }) {
  const ver = el('button', { type: 'button', className: 'ver', tabIndex: -1, textContent: 'no Explorador ↗', title: 'Mostrar no Explorador do Windows' });
  ver.addEventListener('click', (e) => {
    e.stopPropagation();
    A.mostrar(l.id);
  });
  const nome = el('span', { className: 'nome', textContent: l.titulo, title: l.caminho }, el('span', { className: 'onde', textContent: l.onde }));
  return linha(classe, abrir, el('span', { className: 'sinal', ariaHidden: 'true', textContent: l.tipo === 'livro' ? '▤' : '▫' }), nome, direita, ver);
}
const paginas = (l) => {
  const aviso = SITUACAO[l.situacao];
  return el('span', { className: 'quando', title: PORQUE[l.situacao] || '' }, aviso ? `${aviso}${l.paginas ? ' · ' : ''}` : '', l.paginas ? `${mil(l.paginas)} pág.` : '');
};

const linhaTrecho = (id, p, texto) =>
  linha('trecho', () => A.abrir(id, p.pagina, texto), el('span', { className: 'pag', textContent: `pág. ${mil(p.pagina)}` }), el('span', { className: 'texto' }, ...p.trecho.map((x) => (x.m ? el('mark', { textContent: x.t }) : x.t))));

/** Põe na tela títulos (texto) e linhas, na ordem. */
function por(partes, vazio) {
  linhas = partes.filter((p) => p.e);
  $('lista').replaceChildren(...partes.map((p) => p.e || p));
  if (!linhas.length) $('lista').append(el('div', { className: 'vazio', textContent: vazio }));
}
const titulo = (t) => el('h2', { textContent: t });

const MAXIMO = 300;
function listar() {
  const visiveis = livros.filter(serve);
  const lendo = leituras.map((x) => ({ ...x, l: porId.get(x.id) })).filter((x) => x.l && serve(x.l)).slice(0, 5);
  const partes = [];
  if (lendo.length) partes.push(titulo('Continuar lendo'), ...lendo.map((x) => linhaLivro(x.l, { abrir: () => A.abrir(x.id), direita: el('span', { className: 'quando' }, 'pág. ', el('b', { textContent: mil(x.pagina) }), ` de ${mil(x.l.paginas)}`) })));
  partes.push(titulo(`${mil(visiveis.length)} ${visiveis.length === 1 ? 'PDF' : 'PDFs'}`), ...visiveis.slice(0, MAXIMO).map((l) => linhaLivro(l, { abrir: () => A.abrir(l.id), direita: paginas(l) })));
  por(partes, andamento && andamento.fase !== 'erro' ? 'Lendo os seus PDFs pela primeira vez. A lista enche aos poucos.' : 'Nenhum PDF com esse filtro.');
  if (visiveis.length > MAXIMO) $('lista').append(el('div', { className: 'vazio', textContent: `+${visiveis.length - MAXIMO}: digite parte do título para achar.` }));
  escolher(0, false);
}

/** Linhas de um livro achado, com os trechos e o botão que mostra as outras páginas. */
function achado(r, texto) {
  const l = porId.get(r.id);
  if (!l) return [];
  const cabeca = linhaLivro(l, { classe: 'obra', abrir: () => A.abrir(l.id, r.paginas[0].pagina, texto), direita: el('span', { className: 'quando' }, el('b', { textContent: mil(r.n) }), r.n === 1 ? ' página' : ' páginas') });
  const partes = [cabeca, ...r.paginas.map((p) => linhaTrecho(l.id, p, texto))];
  if (r.n > r.paginas.length) {
    const b = el('button', { type: 'button', className: 'todas', textContent: `ver as ${mil(r.n)} páginas` });
    b.addEventListener('click', async () => {
      const minha = vez;
      const t = await A.trechos(l.id, texto);
      if (minha !== vez) return;
      const novas = t.paginas.map((p) => linhaTrecho(l.id, p, texto));
      const de = linhas.indexOf(cabeca) + 1;
      linhas.splice(de, r.paginas.length, ...novas).forEach((x) => x.e.remove());
      b.replaceWith(...novas.map((x) => x.e), ...(t.mais ? [el('div', { className: 'vazio', textContent: `+${mil(t.mais)} páginas: abra o livro e use ‹ ›.` })] : []));
      escolher(de);
    });
    partes.push(b);
  }
  return partes;
}

async function procurar({ manter = false } = {}) {
  const minha = ++vez;
  const texto = $('filtro').value.trim();
  if (!X.termos(texto).length) return rodape(), listar();
  const ids = filtro.tipo || filtro.pasta ? livros.filter(serve).map((l) => l.id) : null;
  const r = await A.buscar(texto, ids);
  if (minha !== vez) return; // já digitou outra coisa
  const nomes = livros.filter((l) => r.titulos.includes(l.id) && serve(l));
  const partes = [];
  if (nomes.length) partes.push(titulo('No título'), ...nomes.slice(0, 8).map((l) => linhaLivro(l, { abrir: () => A.abrir(l.id), direita: paginas(l) })));
  if (r.livros.length) partes.push(titulo(`Dentro dos textos · ${mil(r.total)} ${r.total === 1 ? 'página' : 'páginas'}`), ...r.livros.flatMap((x) => achado(x, texto)));
  const rolagem = $('lista').scrollTop;
  por(partes, 'Nada com essas palavras. Livro em inglês se acha com a palavra em inglês.');
  if (r.maisLivros) $('lista').append(el('div', { className: 'vazio', textContent: `+${mil(r.maisLivros)} livros com essas palavras: acrescente uma palavra ou use o filtro.` }));
  escolher(manter ? atual : 0, false);
  $('lista').scrollTop = manter ? rolagem : 0;
  rodape();
}

function rodape() {
  const r = $('rodape');
  const lendo = andamento && andamento.fase !== 'erro';
  r.classList.toggle('lendo', Boolean(lendo));
  if (lendo) {
    const { fase, feitos, total, nome } = andamento;
    r.textContent = fase === 'imagem' ? `Reconhecendo o texto dos digitalizados: ${mil(feitos)} de ${mil(total)} páginas · ${nome}` : `Lendo PDFs novos: ${mil(feitos)} de ${mil(total)} · ${nome}`;
    return;
  }
  const faltam = livros.filter((l) => l.situacao === 'digitalizado').length;
  const ruins = livros.filter((l) => l.situacao === 'erro');
  r.textContent = [andamento ? `A leitura parou: ${andamento.nome}` : '', `${mil(livros.length)} PDFs, ${mil(livros.reduce((s, l) => s + l.paginas, 0))} páginas`, faltam ? `${faltam} só imagem, à espera da tomada` : '', ruins.length ? `não abre: ${ruins.map((l) => l.titulo).join(', ')}` : ''].filter(Boolean).join(' · ');
  r.title = r.textContent;
}

function receber(d) {
  livros = d.livros.map((l) => ({ ...l, onde: l.onde.split('\\').slice(-4).join(' › ') }));
  livros.sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt-BR', { sensitivity: 'base', numeric: true }));
  porId = new Map(livros.map((l) => [l.id, l]));
  leituras = d.leituras;
  andamento = d.andamento;
  const pastas = [...new Set(livros.map((l) => l.pasta))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  if (!pastas.includes(filtro.pasta)) filtro.pasta = '';
  $('pasta').replaceChildren(el('option', { value: '', textContent: 'Todas as pastas' }), ...pastas.map((p) => el('option', { value: p, textContent: p })));
  $('pasta').value = filtro.pasta;
}

function mostrarFiltro() {
  for (const b of document.querySelectorAll('[data-tipo]')) b.className = b.dataset.tipo === filtro.tipo ? 'aqui' : '';
}
for (const b of document.querySelectorAll('[data-tipo]')) {
  b.addEventListener('click', () => {
    filtro.tipo = b.dataset.tipo;
    mostrarFiltro();
    procurar();
    $('filtro').focus();
  });
}
$('pasta').addEventListener('change', () => {
  filtro.pasta = $('pasta').value;
  procurar();
});

let digitando = null;
$('filtro').addEventListener('input', () => {
  clearTimeout(digitando);
  digitando = setTimeout(procurar, 130);
});

document.addEventListener('keydown', (e) => {
  if (document.activeElement === $('pasta')) return;
  const teclas = {
    ArrowDown: () => escolher(atual + 1),
    ArrowUp: () => escolher(atual - 1),
    PageDown: () => escolher(atual + 10),
    PageUp: () => escolher(atual - 10),
    Enter: () => linhas[atual]?.abrir(),
    Escape: () => (($('filtro').value = ''), procurar()),
  };
  const botao = e.key === 'Enter' && document.activeElement && document.activeElement.tagName === 'BUTTON';
  if (e.ctrlKey && e.key.toLowerCase() === 'f') {
    e.preventDefault();
    $('filtro').focus();
    return $('filtro').select();
  }
  if (!teclas[e.key] || botao || e.ctrlKey) return;
  e.preventDefault();
  teclas[e.key]();
});

/** Lê tudo de novo sem mexer no que se digitou nem na rolagem. */
async function atualizar() {
  const d = await A.inicio();
  const antes = JSON.stringify([livros.length, leituras]);
  receber(d);
  if ($('filtro').value.trim()) return rodape();
  const rolagem = $('lista').scrollTop;
  const escolhida = atual;
  if (JSON.stringify([livros.length, leituras]) !== antes) {
    listar();
    $('lista').scrollTop = rolagem;
    escolher(escolhida, false);
  }
  rodape();
}
window.addEventListener('focus', atualizar);
let ultimo = 0;
A.aoAndar((a) => {
  const acabou = andamento && (!a || a.fase === 'erro');
  andamento = a;
  rodape();
  // Enquanto lê, a lista cresce de tempos em tempos; no fim, uma última vez.
  if (acabou || Date.now() - ultimo > 5000) {
    ultimo = Date.now();
    atualizar();
  }
});
A.aoPedir((t) => {
  $('filtro').value = t;
  filtro = { tipo: '', pasta: '' };
  $('pasta').value = '';
  mostrarFiltro();
  procurar();
});
mostrarFiltro();
A.inicio().then((d) => {
  receber(d);
  $('filtro').value ||= new URLSearchParams(location.search).get('busca') || '';
  procurar();
  $('filtro').focus();
  document.body.dataset.pronto = 'sim';
});
