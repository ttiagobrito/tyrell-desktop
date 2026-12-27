// O lançador: digita, setas escolhem, Enter abre, Esc fecha. Ctrl+Enter procura
// dentro dos PDFs e Shift+Enter anota, sem passar pela lista.
'use strict';
(function () {
  const A = window.agenda;
  const V = window.Vista;
  const { simples } = window.Achados;
  const $ = (id) => document.getElementById(id);
  /** O que o processo principal respondeu por último: { vez, itens }. */
  let achado = { vez: 0, itens: [] };
  let atual = 0;
  let vez = 0;
  let pedido = Promise.resolve();
  let fecha = null;
  let ocupado = false;

  const el = (tag, props, ...filhos) => {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...filhos);
    return e;
  };

  /** O nome com o que se digitou em destaque. */
  function marcado(nome, palavras) {
    const letras = [...nome];
    const s = letras.map((l) => simples(l));
    const aceso = letras.map(() => false);
    const junto = s.join('');
    const onde = s.flatMap((l, i) => [...l].map(() => i));
    for (const p of palavras) for (let i = junto.indexOf(p); i >= 0; i = junto.indexOf(p, i + p.length)) for (let k = i; k < i + p.length; k++) aceso[onde[k]] = true;
    const partes = [];
    letras.forEach((l, i) => {
      if (i && aceso[i] === aceso[i - 1]) partes.at(-1).t += l;
      else partes.push({ t: l, m: aceso[i] });
    });
    return partes.map((x) => (x.m ? el('mark', { textContent: x.t }) : x.t));
  }

  const medir = () => A.lancadorAltura(Math.ceil($('caixa').scrollHeight - $('lista').clientHeight + $('lista').scrollHeight + 3));

  function escolher(i) {
    const n = achado.itens.length;
    atual = n ? (i + n) % n : 0;
    const e = $('lista').querySelectorAll('.item');
    e.forEach((x, k) => x.setAttribute('aria-selected', String(k === atual)));
    if (atual === 0) $('lista').scrollTop = 0;
    else e[atual]?.scrollIntoView({ block: 'nearest' });
  }

  function mostrar() {
    const palavras = simples($('texto').value).split(/\s+/).filter(Boolean);
    let grupo = '';
    const partes = [];
    achado.itens.forEach((x, i) => {
      if (x.grupo !== grupo) partes.push(el('h2', { textContent: (grupo = x.grupo) }));
      const e = el('div', { className: 'item', role: 'option' });
      e.innerHTML = window.Marca.icone(x.icone);
      e.append(el('span', { className: 'nome', title: x.nome }, ...marcado(x.nome, palavras)), el('small', { textContent: x.dica || '' }));
      e.addEventListener('mousemove', () => i !== atual && escolher(i));
      e.addEventListener('click', () => abrir(i));
      partes.push(e);
    });
    $('lista').replaceChildren(...partes);
    escolher(0);
    medir();
  }

  function procurar() {
    const minha = ++vez;
    pedido = A.lancadorBuscar($('texto').value).then((r) => {
      if (minha !== vez) return;
      achado = r;
      mostrar();
    });
    return pedido;
  }

  /** `qual`: o número na lista, ou o tipo ('pdfs', 'anotar'). */
  async function abrir(qual) {
    if (ocupado) return;
    await pedido; // quem digita e já aperta Enter abre o que digitou, não o resultado anterior
    const i = typeof qual === 'number' ? qual : achado.itens.findIndex((x) => x.tipo === qual);
    const x = achado.itens[i];
    if (!x) return;
    if (x.tipo === 'anotar') return anotar(x.texto);
    A.lancadorAbrir(achado.vez, i);
  }

  /** Mostra o aviso no lugar da lista. Com `some`, fecha sozinho depois de um tempo. */
  function avisar(texto, botoes = [], some = true) {
    clearTimeout(fecha);
    const b = botoes.map(([nome, fn]) => {
      const e = el('button', { type: 'button', textContent: nome });
      e.addEventListener('click', fn);
      return e;
    });
    $('lista').replaceChildren();
    achado = { vez: 0, itens: [] };
    $('aviso').replaceChildren(el('span', { textContent: texto }), ...b);
    $('aviso').hidden = false;
    medir();
    if (some) fecha = setTimeout(() => A.lancadorFechar(), botoes.length ? 6000 : 2500);
  }

  async function anotar(texto) {
    ocupado = true;
    avisar('Anotando…', [], false);
    const r = await A.anotar(texto);
    ocupado = false;
    const a = V.anotado(r);
    if (!a.ok) return avisar(a.texto, [], false); // o que se digitou continua no campo
    $('texto').value = '';
    const desfazer = async () => {
      const voltas = await Promise.all(a.lista ? a.lista.map((x) => A.lista(x.id, 'apagar')) : [A.apagar(a.item.id)]);
      avisar(voltas.every((x) => x && x.status === 200) ? 'Desfeito.' : 'Não deu para desfazer. Tente pelo bot.');
    };
    const presente = async () => {
      const p = await A.presente(a.item.id, a.item.data);
      avisar(p && p.status === 200 ? '🎁 Presente anotado.' : 'Não deu para anotar o presente.');
    };
    avisar(a.texto, [...(a.presente ? [['🎁 Sim', presente]] : []), ...(a.lista && !a.lista.length ? [] : [['Desfazer', desfazer]])]);
  }

  $('texto').addEventListener('input', () => {
    clearTimeout(fecha);
    $('aviso').hidden = true;
    procurar();
  });
  document.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Escape') return A.lancadorFechar();
    if (e.target.tagName === 'BUTTON') return;
    const teclas = { ArrowDown: () => escolher(atual + 1), ArrowUp: () => escolher(atual - 1), Enter: () => abrir(e.ctrlKey ? 'pdfs' : e.shiftKey ? 'anotar' : atual) };
    if (!teclas[e.key]) return;
    e.preventDefault();
    if (!e.repeat || e.key !== 'Enter') teclas[e.key]();
  });
  A.aoAbrirLancador(() => {
    clearTimeout(fecha);
    $('aviso').hidden = true;
    $('texto').value = '';
    $('texto').focus();
    procurar();
  });
})();
