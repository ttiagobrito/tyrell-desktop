// Janela Git: o que mudou, o que vai no commit e o histórico. Setas andam, Espaço marca, Enter abre o arquivo.
'use strict';

const G = window.repositorio;
const $ = (id) => document.getElementById(id);
const el = (tag, props, ...filhos) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...filhos.filter((f) => f !== null && f !== undefined && f !== false));
  return e;
};
const semAcento = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const LETRAS = { M: 'mudou', A: 'novo', D: 'apagado', R: 'renomeado', C: 'copiado', T: 'mudou de tipo', U: 'em conflito', '?': 'novo, fora do Git' };
const GRUPOS = [['conflito', 'EM CONFLITO'], ['marcado', 'VAI NO COMMIT'], ['mudou', 'MUDOU']];
const MAXIMO = 300;

let repos = [];
let repo = 0;
let estado = null;
let historico = [];
let aba = 'mudancas';
/** O que está na tela, na ordem, e a chave do escolhido. */
let visiveis = [];
let atual = null;
let ocupado = false;
let vezDiff = 0;
let vezLer = 0;
let ultimo = '';
/** Mensagem começada em cada repositório: trocar de um para outro não a perde. */
const rascunhos = new Map();

const chave = (x) => x.id || `${x.grupo} ${x.letra} ${x.caminho}`;
function avisar(texto = '', erro = false) {
  $('aviso').textContent = texto;
  $('aviso').classList.toggle('erro', erro);
}

function desenharTopo() {
  $('repos').replaceChildren(...repos.map((r, i) => el('button', { type: 'button', textContent: r.nome, title: r.caminho, className: i === repo ? 'aqui' : '', disabled: ocupado, onclick: () => trocar(i) })));
  const s = estado || {};
  $('nome').textContent = s.erro ? '' : s.ramo || 'fora de um ramo';
  $('remoto').textContent = !estado || s.erro ? '' : !s.ramo ? '' : !s.remoto ? 'só neste PC' : [s.frente && `${s.frente} por enviar`, s.atras && `${s.atras} por receber`].filter(Boolean).join(', ') || `igual a ${s.remoto}, na última consulta`;
  const falta = Boolean(s.ramo && !s.vazio && (!s.remoto || s.frente));
  $('enviar').hidden = !falta;
  $('enviar').disabled = ocupado;
  $('enviar').textContent = `Enviar para ${s.remoto || `origin/${s.ramo}`}`;
  for (const a of ['mudancas', 'historico']) $(`aba-${a}`).setAttribute('aria-selected', String(a === aba));
  $('gravar').hidden = aba !== 'mudancas';
  const marcados = (s.itens || []).filter((x) => x.grupo === 'marcado').length;
  $('commit').textContent = marcados ? `Commit de ${marcados}` : 'Commit';
  $('commit').disabled = ocupado || !marcados || !$('mensagem').value.trim();
}

const linhaBase = (x, classe, ...filhos) => el('div', { className: `item ${classe}${chave(x) === atual ? ' aqui' : ''}`, onclick: () => escolher(x) }, ...filhos);

function linhaArquivo(x) {
  const corte = x.caminho.replace(/\/$/, '').lastIndexOf('/') + 1;
  const caixa =
    x.grupo === 'conflito'
      ? null
      : el('button', {
          type: 'button',
          className: 'caixa',
          tabIndex: -1,
          textContent: x.grupo === 'marcado' ? '[✓]' : '[ ]',
          title: x.grupo === 'marcado' ? 'Tirar do commit (a mudança fica)' : 'Pôr no commit',
          disabled: ocupado,
          onclick: (e) => (e.stopPropagation(), virar([x])),
        });
  const e = linhaBase(x, 'mudanca', caixa, el('span', { className: `letra${'A?'.includes(x.letra) ? ' nova' : 'DU'.includes(x.letra) ? ' saiu' : ''}`, textContent: x.letra, title: LETRAS[x.letra] || '' }), el('span', { className: 'arquivo', title: x.antigo ? `${x.antigo} → ${x.caminho}` : x.caminho }, x.caminho.slice(corte), ' ', el('small', { textContent: x.caminho.slice(0, corte) })));
  e.ondblclick = () => G.abrir(repo, x);
  return e;
}

const NS = 'http://www.w3.org/2000/svg';
const LARGO = 14;
const FAIXAS = 8;
/** Um trecho do rastro, com a luz por baixo. A faixa 0 costuma ser a do ramo atual. */
function rastro({ col, passa, entra, sai }, colunas) {
  const x = (i) => 9 + Math.min(i, FAIXAS - 1) * LARGO;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', String(Math.min(colunas, FAIXAS) * LARGO + 6));
  const por = (tag, classe, attrs) => {
    const e = document.createElementNS(NS, tag);
    e.setAttribute('class', classe);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    svg.append(e);
  };
  const traco = (i, d) => ['luz', 'fio'].forEach((c) => por('path', `${c} c${i % 5}`, { d }));
  for (const i of passa) traco(i, `M${x(i)} 0V42`);
  for (const i of entra) traco(i, i === col ? `M${x(i)} 0V21` : `M${x(i)} 0C${x(i)} 14 ${x(col)} 8 ${x(col)} 21`);
  for (const i of sai) traco(i, i === col ? `M${x(i)} 21V42` : `M${x(col)} 21C${x(col)} 34 ${x(i)} 28 ${x(i)} 42`);
  por('circle', `c${col % 5}`, { cx: x(col), cy: 21, r: 3.6 });
  return svg;
}
function linhaCommit(c, colunas) {
  const refs = c.refs.map((r) => el('span', { className: r.startsWith('HEAD') ? 'ref atual' : 'ref', textContent: r.replace('HEAD -> ', '').replace('tag: ', '') }));
  const quando = new Date(c.quando).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
  return linhaBase(c, 'commit', rastro(c.trilha, colunas), el('div', { className: 'texto', title: c.titulo }, el('div', {}, ...refs, c.titulo), el('small', { textContent: `${quando}  ${c.id.slice(0, 7)}  ${c.autor}` })));
}

function desenharLista() {
  const f = semAcento($('filtro').value.trim());
  const lista = $('lista');
  const rolagem = lista.scrollTop;
  const partes = [];
  visiveis = [];
  if (estado && estado.erro) partes.push(el('div', { className: 'vazio', textContent: estado.erro }));
  else if (aba === 'historico') {
    visiveis = historico.filter((c) => semAcento(`${c.titulo} ${c.refs.join(' ')} ${c.id}`).includes(f));
    const colunas = Math.max(1, ...historico.map((c) => 1 + Math.max(c.trilha.col, ...c.trilha.passa, ...c.trilha.sai)));
    partes.push(...visiveis.map((c) => linhaCommit(c, colunas)));
    if (!visiveis.length) partes.push(el('div', { className: 'vazio', textContent: f ? 'Nenhum commit com isso.' : 'Ainda não há commits.' }));
  } else if (estado) {
    for (const [grupo, nome] of GRUPOS) {
      const deles = estado.itens.filter((x) => x.grupo === grupo && semAcento(x.caminho).includes(f));
      if (!deles.length) continue;
      const verbo = grupo === 'marcado' ? 'tirar' : 'marcar';
      const todos = grupo !== 'conflito' && el('button', { type: 'button', textContent: deles.length === 1 ? `${verbo} 1` : `${verbo} os ${deles.length}`, disabled: ocupado, onclick: () => virar(deles) });
      partes.push(el('div', { className: 'grupo' }, el('span', { textContent: `${nome}  ${deles.length}` }), todos));
      const mostra = deles.slice(0, MAXIMO);
      visiveis.push(...mostra);
      partes.push(...mostra.map(linhaArquivo));
      if (deles.length > MAXIMO) partes.push(el('div', { className: 'vazio', textContent: `+${deles.length - MAXIMO} itens: filtre pelo nome para ver.` }));
    }
    if (!partes.length) partes.push(el('div', { className: 'vazio', textContent: f ? 'Nenhuma mudança com esse nome.' : 'Nada mudou desde o último commit.' }));
  }
  lista.replaceChildren(...partes);
  lista.scrollTop = rolagem;
}

function desenharDiff(titulo, texto) {
  $('titulo').textContent = titulo;
  // Só depois do primeiro @@ um + ou - é linha do arquivo; antes, é cabeçalho.
  let dentro = false;
  const linhas = texto.replace(/\n$/, '').split('\n').map((l) => {
    if (l.startsWith('diff --')) dentro = false;
    if (/^@@/.test(l)) dentro = true;
    const classe = /^@@/.test(l) ? 'trecho' : dentro ? (l[0] === '+' ? 'mais' : l[0] === '-' ? 'menos' : '') : /^(diff|index|---|\+\+\+|new file|deleted file|similarity|rename|old mode|new mode)/.test(l) ? 'cabeca' : '';
    return el('div', { className: classe, textContent: l.replace(/\r$/, '') });
  });
  $('diff').replaceChildren(...linhas);
}
async function mostrarDiff(x, manter = false) {
  const minha = ++vezDiff;
  if (!x) return desenharDiff('', '');
  const texto = x.id ? await G.commit(repo, x.id) : await G.diferenca(repo, x);
  if (minha !== vezDiff) return;
  const rolagem = $('diff').scrollTop;
  desenharDiff(x.id ? x.titulo : `${x.caminho}  (${LETRAS[x.letra] || x.letra})`, texto || 'Sem diferença no texto.');
  $('diff').scrollTop = manter ? rolagem : 0;
}

function escolher(x) {
  atual = x ? chave(x) : null;
  const linhas = $('lista').querySelectorAll('.item');
  visiveis.forEach((v, i) => linhas[i].classList.toggle('aqui', chave(v) === atual));
  const i = visiveis.findIndex((v) => chave(v) === atual);
  if (i >= 0) linhas[i].scrollIntoView({ block: 'nearest' });
  $('lista').focus({ preventScroll: true });
  mostrarDiff(x);
}

/** Lê tudo de novo. Sem novidade, não redesenha; o que se escolheu continua escolhido. */
async function ler(sempre = false) {
  if (!repos.length) return;
  const minha = ++vezLer;
  const [s, h] = await Promise.all([G.estado(repo), G.historico(repo)]);
  if (minha !== vezLer) return;
  const novo = JSON.stringify([s, h]);
  if (!sempre && novo === ultimo) return;
  ultimo = novo;
  estado = s;
  historico = h;
  desenharTopo();
  desenharLista();
  const x = visiveis.find((v) => chave(v) === atual);
  if (!x) atual = null;
  if (!x || !x.id) mostrarDiff(x, true);
}

async function trocar(i) {
  if (ocupado) return;
  rascunhos.set(repo, $('mensagem').value);
  repo = i;
  try {
    localStorage.setItem('repo', repos[i].nome);
  } catch {
    // só não lembra na próxima vez
  }
  $('mensagem').value = rascunhos.get(i) || '';
  $('filtro').value = '';
  estado = null;
  historico = [];
  visiveis = [];
  atual = null;
  avisar();
  $('lista').replaceChildren();
  $('lista').scrollTop = 0;
  desenharTopo();
  mostrarDiff(null);
  await ler(true);
}
function verAba(qual) {
  aba = qual;
  atual = null;
  $('lista').scrollTop = 0;
  desenharTopo();
  desenharLista();
  mostrarDiff(null);
}

/** Uma ação por vez, com o resultado no rodapé. */
async function fazer(durante, acao, depois) {
  if (ocupado) return;
  ocupado = true;
  avisar(durante);
  desenharTopo();
  desenharLista();
  let r;
  try {
    r = await acao();
  } catch (e) {
    r = { ok: false, texto: e.message };
  }
  ocupado = false;
  avisar(r.ok ? depois(r) : r.texto, !r.ok);
  await ler(true);
}
function virar(itens) {
  const tirar = itens[0].grupo === 'marcado';
  const i = visiveis.findIndex((v) => chave(v) === atual);
  // Marcado, o item muda de grupo: a escolha passa para o vizinho, e dá para seguir marcando.
  if (itens.length === 1 && i >= 0 && chave(itens[0]) === atual) {
    const viz = [visiveis[i + 1], visiveis[i - 1]].find((v) => v && v.grupo === itens[0].grupo);
    atual = viz ? chave(viz) : null;
  }
  return fazer('', () => (tirar ? G.desmarcar(repo, itens) : G.marcar(repo, itens)), () => '');
}
function gravar() {
  if ($('commit').disabled) return;
  return fazer('Fazendo o commit…', () => G.gravar(repo, $('mensagem').value), (r) => {
    $('mensagem').value = '';
    rascunhos.delete(repo);
    return `Commit feito.\n${r.texto.split('\n')[0]}`;
  });
}

$('gravar').addEventListener('submit', (e) => (e.preventDefault(), gravar()));
$('mensagem').addEventListener('input', desenharTopo);
$('enviar').addEventListener('click', () => fazer('Enviando…', () => G.enviar(repo), () => 'Enviado.'));
$('aba-mudancas').addEventListener('click', () => verAba('mudancas'));
$('aba-historico').addEventListener('click', () => verAba('historico'));
$('filtro').addEventListener('input', desenharLista);
document.addEventListener('keydown', (e) => {
  if (e.target === $('mensagem')) {
    if (e.key === 'Enter' && e.ctrlKey) (e.preventDefault(), gravar());
    return;
  }
  if (e.key === 'F5') return void (e.preventDefault(), ler(true));
  if (e.target.tagName === 'BUTTON' || e.target === $('diff') || e.ctrlKey || e.altKey) return;
  const i = visiveis.findIndex((v) => chave(v) === atual);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const n = Math.max(0, Math.min(visiveis.length - 1, i < 0 ? 0 : i + (e.key === 'ArrowDown' ? 1 : -1)));
    if (visiveis[n]) escolher(visiveis[n]);
  } else if (i >= 0 && aba === 'mudancas' && e.target !== $('filtro')) {
    const x = visiveis[i];
    if (e.key === ' ' && x.grupo !== 'conflito') (e.preventDefault(), virar([x]));
    else if (e.key === 'Enter') (e.preventDefault(), G.abrir(repo, x));
  }
});
window.addEventListener('focus', () => ocupado || ler());
// O Claude e o VS Code mexem nos arquivos enquanto a janela está aberta.
setInterval(() => document.visibilityState === 'visible' && !ocupado && ler(), 5_000);

G.lista().then((l) => {
  repos = l;
  if (!l.length) return avisar('Não achei repositórios na pasta dos projetos.');
  let guardado = null;
  try {
    guardado = localStorage.getItem('repo');
  } catch {
    // começa pelo da pasta do terminal
  }
  repo = Math.max(0, l.findIndex((r) => (guardado ? r.nome === guardado : r.principal)));
  desenharTopo();
  return ler(true);
});
