// Janela Arquivos: recentes e pastas. Digitar filtra; setas, Enter e Backspace navegam.
'use strict';

const A = window.arquivos;
const $ = (id) => document.getElementById(id);
let lugares = [];
/** null = recentes; senão, a pasta aberta. */
let aqui = null;
let itens = [];
let visiveis = [];
let atual = 0;
let vez = 0;

const el = (tag, props, ...filhos) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...filhos.filter((f) => f !== null && f !== undefined));
  return e;
};
const SINAL = { leitor: '¶', livro: '▤', janela: '▣', editor: '‹›', programa: '▪', nada: '⊘' };
const semAcento = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function quando(ms) {
  const d = new Date(ms);
  const dia = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dias = Math.round((dia(new Date()) - dia(d)) / 86_400_000);
  const hora = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (dias === 0) return `hoje ${hora}`;
  if (dias === 1) return `ontem ${hora}`;
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' });
}
const tamanho = (b) => (b < 1024 ? `${b} B` : b < 1_048_576 ? `${Math.round(b / 1024)} kB` : `${(b / 1_048_576).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`);

function desenharTopo() {
  $('lugares').replaceChildren(
    ...[{ nome: 'Recentes', caminho: null }, ...lugares].map((l) => el('button', { type: 'button', className: l.caminho === (aqui && aqui.caminho) || (!l.caminho && !aqui) ? 'aqui' : '', textContent: l.nome, title: l.caminho || 'Últimos arquivos usados', onclick: () => ir(l.caminho) })),
  );
  const c = $('caminho');
  if (!aqui) return c.replaceChildren('últimos arquivos que você usou');
  const partes = aqui.caminho.split('\\').filter(Boolean);
  const rede = aqui.caminho.startsWith('\\\\') ? '\\\\' : '';
  c.replaceChildren(
    ...partes.flatMap((p, i) => {
      const ate = rede + partes.slice(0, i + 1).join('\\') + (i === 0 ? '\\' : '');
      return i === partes.length - 1 ? [el('b', { textContent: p })] : [el('button', { type: 'button', textContent: p, title: ate, onclick: () => ir(ate) }), '›'];
    }),
  );
}

function escolher(i, rolar = true) {
  atual = Math.max(0, Math.min(i, visiveis.length - 1));
  [...$('lista').querySelectorAll('.item')].forEach((e, n) => e.setAttribute('aria-selected', String(n === atual)));
  const e = $('lista').querySelectorAll('.item')[atual];
  if (e && rolar) e.scrollIntoView({ block: 'nearest' });
  const x = visiveis[atual];
  $('rodape').textContent = x ? x.caminho : `${visiveis.length} itens`;
}

function abrir(x) {
  if (!x) return;
  if (x.pasta) ir(x.caminho);
  else if (x.tipo === 'nada') A.mostrar(x.caminho);
  else A.abrir(x.caminho);
}

const MAXIMO = 400;
function desenharLista(aviso) {
  const f = semAcento($('filtro').value.trim());
  const acha = itens.filter((x) => semAcento(x.nome).includes(f));
  visiveis = acha.slice(0, MAXIMO);
  $('lista').replaceChildren(
    ...visiveis.map((x, i) => {
      const ver = el('button', { type: 'button', className: 'ver', tabIndex: -1, textContent: 'no Explorador ↗', title: 'Mostrar no Explorador do Windows' });
      ver.addEventListener('click', (e) => {
        e.stopPropagation();
        A.mostrar(x.caminho);
      });
      let rodar = '';
      if (x.roda) {
        rodar = el('button', { type: 'button', className: 'ver', tabIndex: -1, textContent: '▶ rodar', title: 'Rodar o script inteiro num R novo, ao lado' });
        rodar.addEventListener('click', (e) => {
          e.stopPropagation();
          A.rodar(x.caminho);
        });
      }
      const nome = el('span', { className: 'nome', textContent: x.nome, title: x.tipo === 'nada' ? 'Programa: a agenda não executa, só mostra onde está' : x.caminho });
      if (!aqui) nome.append(el('span', { className: 'onde', textContent: x.onde }));
      const linha = el('div', { className: x.pasta ? 'item pasta' : 'item', role: 'option' }, el('span', { className: 'sinal', ariaHidden: 'true', textContent: x.pasta ? '▸' : SINAL[x.tipo] }), nome, el('span', { className: 'quando' }, el('span', { className: 'tam', textContent: x.pasta || x.tamanho == null ? '' : `${tamanho(x.tamanho)}  ` }), quando(x.quando)), el('span', { className: 'botoes' }, rodar, ver));
      linha.addEventListener('click', () => (escolher(i, false), abrir(x)));
      return linha;
    }),
  );
  if (aviso || !visiveis.length) $('lista').append(el('div', { className: 'vazio', textContent: aviso || (f ? 'Nada com esse nome aqui.' : aqui ? 'Pasta vazia.' : 'Nenhum arquivo recente.') }));
  if (acha.length > MAXIMO) $('lista').append(el('div', { className: 'vazio', textContent: `+${acha.length - MAXIMO} itens: digite parte do nome para achar.` }));
  escolher(0);
}

/** Vai para uma pasta, ou para os recentes (null). `manter`: só atualiza, sem perder o filtro e o lugar. */
async function ir(caminho, manter = false) {
  const minha = ++vez;
  const r = caminho ? await A.pasta(caminho) : { itens: await A.recentes() };
  if (minha !== vez) return; // outro clique passou na frente
  const onde = visiveis[atual] && visiveis[atual].caminho;
  aqui = caminho ? r : null;
  itens = r.itens;
  if (!manter) $('filtro').value = '';
  desenharTopo();
  const rolagem = $('lista').scrollTop;
  desenharLista(r.erro);
  if (manter) {
    const i = visiveis.findIndex((x) => x.caminho === onde);
    if (i >= 0) escolher(i, false);
    $('lista').scrollTop = rolagem;
  } else {
    $('lista').scrollTop = 0;
    $('filtro').focus();
  }
}

$('filtro').addEventListener('input', () => desenharLista());
document.addEventListener('keydown', (e) => {
  const teclas = {
    ArrowDown: () => escolher(atual + 1),
    ArrowUp: () => escolher(atual - 1),
    PageDown: () => escolher(atual + 12),
    PageUp: () => escolher(atual - 12),
    Enter: () => abrir(visiveis[atual]),
    Escape: () => (($('filtro').value = ''), desenharLista()),
    F5: () => ir(aqui && aqui.caminho, true),
  };
  if (e.key === 'Backspace' && !$('filtro').value && aqui) {
    e.preventDefault();
    return ir(aqui.pai);
  }
  const botao = e.key === 'Enter' && document.activeElement && document.activeElement.tagName === 'BUTTON';
  if (!teclas[e.key] || botao) return;
  e.preventDefault();
  teclas[e.key]();
});
// Voltar para a janela traz a lista de agora.
window.addEventListener('focus', () => ir(aqui && aqui.caminho, true));
A.inicio().then((l) => {
  lugares = l;
  return ir(null);
});
