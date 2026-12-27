// Leitor de Markdown: formata o arquivo e acompanha o que é salvo nele. Só lê.
// HTML dentro do texto aparece como texto (html: false) e nada vem da internet.
'use strict';

const A = window.leitor;
const md = window.markdownit({ html: false, linkify: true });
const $texto = document.getElementById('texto');
const $indice = document.getElementById('indice');
const $aviso = document.getElementById('aviso');
let base = null;
let primeira = true;

/** Bloco no alto da tela, para voltar a ele depois de redesenhar. */
function ancora() {
  if (scrollY < 4) return null;
  const blocos = [...$texto.querySelectorAll('h1,h2,h3,h4,p,li,tr,pre')];
  const i = blocos.findIndex((b) => b.getBoundingClientRect().bottom > 0);
  return i < 0 ? null : { i, texto: blocos[i].textContent, topo: blocos[i].getBoundingClientRect().top, y: scrollY };
}
function voltar(a) {
  if (!a) return;
  const blocos = [...$texto.querySelectorAll('h1,h2,h3,h4,p,li,tr,pre')];
  let melhor = null;
  blocos.forEach((b, i) => {
    if (b.textContent === a.texto && (!melhor || Math.abs(i - a.i) < Math.abs(melhor.i - a.i))) melhor = { b, i };
  });
  // O próprio trecho mudou: fica na mesma altura.
  if (melhor) scrollBy({ top: melhor.b.getBoundingClientRect().top - a.topo, behavior: 'instant' });
  else scrollTo({ top: a.y, behavior: 'instant' });
}

function formatar(texto) {
  const cabeca = /^---\r?\n([\s\S]*?)\r?\n---(\r?\n|$)/.exec(texto);
  const caixa = document.createElement('div');
  caixa.innerHTML = md.render(cabeca ? texto.slice(cabeca[0].length) : texto);
  if (cabeca) {
    const pre = document.createElement('pre');
    pre.className = 'cabeca';
    pre.textContent = cabeca[1];
    caixa.prepend(pre);
  }
  for (const t of caixa.querySelectorAll('table')) {
    const r = document.createElement('div');
    r.className = 'rolo';
    t.replaceWith(r);
    r.append(t);
  }
  for (const li of caixa.querySelectorAll('li')) {
    const onde = li.firstElementChild && li.firstElementChild.tagName === 'P' ? li.firstElementChild : li;
    const no = onde.firstChild;
    const m = no && no.nodeType === 3 && /^\s*\[([ xX])\]\s+/.exec(no.data);
    if (!m) continue;
    no.data = no.data.slice(m[0].length);
    const s = document.createElement('span');
    s.className = 'quadradinho';
    s.textContent = m[1] === ' ' ? '[ ]' : '[✓]';
    onde.prepend(s);
    li.className = m[1] === ' ' ? 'caixa' : 'caixa feita';
  }
  for (const img of caixa.querySelectorAll('img')) {
    try {
      const u = new URL(img.getAttribute('src'), base);
      if (u.protocol === 'file:' && !u.host) img.src = u.href;
      else img.replaceWith(`[imagem da internet: ${img.alt || u.href}]`);
    } catch {
      img.replaceWith(img.alt);
    }
  }
  const usados = new Map();
  for (const h of caixa.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
    const s = h.textContent.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-');
    const n = usados.get(s) || 0;
    usados.set(s, n + 1);
    h.id = n ? `${s}-${n}` : s;
  }
  return caixa;
}

function montarIndice() {
  const hs = [...$texto.querySelectorAll('h1,h2,h3')];
  const atual = hs.filter((h) => h.getBoundingClientRect().top < 60).at(-1);
  $indice.replaceChildren(
    ...hs.map((h) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `n${h.tagName[1]}${h === atual ? ' aqui' : ''}`;
      b.textContent = h.textContent;
      b.addEventListener('click', () => {
        $indice.hidden = true;
        h.scrollIntoView({ behavior: 'instant' });
      });
      return b;
    }),
  );
  if (!hs.length) $indice.append(Object.assign(document.createElement('p'), { textContent: 'Este texto não tem títulos.' }));
}

A.aoReceber((d) => {
  $aviso.hidden = !d.aviso;
  $aviso.textContent = d.aviso || '';
  if (typeof d.texto !== 'string') return;
  base = d.base;
  const a = primeira ? null : ancora();
  $texto.replaceChildren(...formatar(d.texto).childNodes);
  primeira = false;
  voltar(a);
  if (!$indice.hidden) montarIndice();
});
A.aoPedirIndice(() => {
  $indice.hidden = !$indice.hidden;
  if ($indice.hidden) return;
  montarIndice();
  ($indice.querySelector('.aqui') || $indice.querySelector('button'))?.focus();
});
document.addEventListener('click', (e) => {
  if (!$indice.hidden && !$indice.contains(e.target)) $indice.hidden = true;
  const a = e.target.closest('a[href]');
  if (!a) return;
  e.preventDefault();
  const href = a.getAttribute('href');
  if (href.startsWith('#')) {
    let alvo = href.slice(1);
    try {
      alvo = decodeURIComponent(alvo);
    } catch {
      // fica como está
    }
    document.getElementById(alvo)?.scrollIntoView({ behavior: 'instant' });
  } else A.link(href);
});
document.addEventListener('keydown', (e) => e.key === 'Escape' && ($indice.hidden = true));
A.pronto();
