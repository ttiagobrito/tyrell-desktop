// Desenha o painel. Todo texto que vem da agenda entra como texto (textContent),
// nunca como HTML: títulos podem vir do radar, de sites de fora.
'use strict';

(function () {
  const V = window.Vista;
  const A = window.agenda;
  const $ = (id) => document.getElementById(id);
  const conteudo = $('conteudo');
  /**
   * Quantas linhas cada lista mostra, do folgado ao apertado. O widget usa a
   * primeira que couber na altura da tela: os próximos saem antes, porque o
   * calendário já os mostra.
   */
  const FOLGAS = [
    { hoje: 6, atrasadas: 3, proximos: 5, lista: 12 },
    { hoje: 6, atrasadas: 3, proximos: 3, lista: 8 },
    { hoje: 6, atrasadas: 3, proximos: 2, lista: 7 },
    { hoje: 6, atrasadas: 3, proximos: 1, lista: 6 },
    { hoje: 6, atrasadas: 3, proximos: 0, lista: 5 },
    { hoje: 5, atrasadas: 2, proximos: 0, lista: 4 },
    { hoje: 4, atrasadas: 1, proximos: 0, lista: 4 },
    { hoje: 3, atrasadas: 1, proximos: 0, lista: 3 },
  ];
  /**
   * No modo mesa a altura é fixa. Cedem, nesta ordem: próximos e lista, a linha
   * do dólar (o bloco Brasil vira só caixinhas), os nomes dos módulos
   * (os ícones sobem para o título), a barra de horas e os painéis (também estão na
   * barra do topo). O dia e as atrasadas são os últimos.
   */
  const TUDO = { hoje: 6, atrasadas: 3, proximos: 4, lista: 8, traco: true, horas: true, paineis: true, modulos: true };
  const FOLGAS_MESA = [
    {},
    { proximos: 3, lista: 5 },
    { proximos: 4, lista: 8, traco: false, modulos: false },
    { proximos: 3, lista: 5, traco: false, modulos: false },
    { proximos: 2, lista: 4, traco: false, modulos: false },
    { proximos: 2, lista: 3, traco: false, modulos: false },
    { proximos: 2, lista: 3, traco: false, modulos: false, horas: false },
    { proximos: 1, lista: 3, traco: false, modulos: false, horas: false },
    { proximos: 1, lista: 2, traco: false, modulos: false, horas: false },
    { proximos: 0, lista: 2, traco: false, modulos: false, horas: false },
    { proximos: 0, lista: 2, traco: false, modulos: false, horas: false, paineis: false },
    { proximos: 0, lista: 1, atrasadas: 2, hoje: 5, traco: false, modulos: false, horas: false, paineis: false },
    { proximos: 0, lista: 1, atrasadas: 1, hoje: 3, traco: false, modulos: false, horas: false, paineis: false },
  ].map((f) => ({ ...TUDO, ...f }));
  /** Painel lateral (modo mesa) ou o widget do canto. Quem decide é o processo principal. */
  const MESA = new URLSearchParams(location.search).has('mesa');
  if (MESA) document.body.classList.add('mesa', 'painel');
  let max = FOLGAS[0];
  const MARGEM_TELA = 24; // as duas margens que o processo principal deixa (MARGEM)

  let estado = null;
  /**
   * Feito/não feito mostrado na tela antes de a agenda confirmar
   * ('id:ocorrência' → feito). Some quando chega o painel novo.
   */
  const forcado = new Map();
  const chaveDe = (o) => `${o.id}:${o.ocorrencia}`;
  const feitoDe = (o) => (forcado.has(chaveDe(o)) ? forcado.get(chaveDe(o)) : o.feito);
  let timerAviso = null;
  /** Aba das listas ('dia' ou 'lista') e dia tocado no calendário (null = hoje). Não ficam salvos. */
  let aba = 'dia';
  let diaEscolhido = null;
  /** Dia em que a lista chegou a zero (vista.js, diaDoOrigami). Fica guardado: sobrevive a um reinício. */
  let origami = null;
  try {
    origami = localStorage.getItem('origami');
  } catch {
    // sem armazenamento: o origami só some ao reiniciar
  }
  function verOrigami(antes, s) {
    if (!s || !s.dados || !s.dados.lista) return;
    origami = V.diaDoOrigami(antes && antes.dados && antes.dados.lista ? antes.dados.lista.length : 0, s.dados.lista.length, s.dados.hoje, origami);
    try {
      if (origami) localStorage.setItem('origami', origami);
      else localStorage.removeItem('origami');
    } catch {
      // idem
    }
  }
  /** Desenho da marca (texto fixo de marca/marca.js, nunca vindo de fora). */
  function desenho(svgDaMarca, classe) {
    const e = el('div', { class: classe });
    e.innerHTML = svgDaMarca;
    return e;
  }

  /** Itens da lista marcados antes de a agenda confirmar. */
  const listaFeita = new Set();

  function escolherDia(data) {
    const hoje = estado && estado.dados && estado.dados.hoje;
    diaEscolhido = data === hoje || data === diaEscolhido ? null : data;
    aba = 'dia';
    if (recolhido && diaEscolhido) alternarDia();
    else desenhar();
  }

  function abrirAba(qual) {
    aba = qual;
    diaEscolhido = null;
    desenhar();
  }

  /** Dia recolhido: só hora, próximo, barra, placar e anotar. Fica nas preferências do widget. */
  let recolhido = false;

  function alternarDia() {
    recolhido = !recolhido;
    A.recolher(recolhido);
    desenhar();
  }

  function el(tag, props, ...filhos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : String(v));
    }
    for (const f of filhos.flat()) {
      if (f === null || f === undefined || f === false) continue;
      e.append(f instanceof Node ? f : document.createTextNode(String(f)));
    }
    return e;
  }

  function svg(tag, attrs) {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    return e;
  }

  const agora = () => (estado && estado.relogioFixo) || Date.now();
  const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

  const alturaRaiz = () => $('raiz').getBoundingClientRect().height;
  const cabeNaTela = () => (MESA ? $('conteudo').scrollHeight <= $('conteudo').clientHeight : alturaRaiz() <= window.screen.availHeight - MARGEM_TELA);

  function medir() {
    document.body.classList.toggle('rola', !cabeNaTela());
    if (!MESA) A.altura(alturaRaiz());
  }

  /** `botoes`: [rótulo, função] de cada um. */
  function aviso(texto, ...botoes) {
    const a = $('aviso');
    clearTimeout(timerAviso);
    a.replaceChildren(el('span', {}, texto));
    for (const [rotulo, fn] of botoes) {
      a.append(
        el('button', {
          type: 'button',
          onclick: async () => {
            a.hidden = true;
            await fn();
          },
        }, rotulo),
      );
    }
    a.hidden = false;
    timerAviso = setTimeout(() => {
      a.hidden = true;
    }, botoes.length > 1 ? 30_000 : botoes.length ? 12_000 : 8_000); // pergunta fica mais
  }

  // ---------- Ações ----------

  const erroDe = (r) => (r && (r.erro || (r.dados && r.dados.erro))) || 'erro';

  async function marcarLista(i) {
    listaFeita.add(i.id);
    desenhar();
    const r = await A.lista(i.id, 'feito');
    if (!r || r.erro || r.status !== 200) {
      listaFeita.delete(i.id);
      desenhar();
      aviso(`Não deu para marcar: ${erroDe(r)}`);
      return;
    }
    aviso(`✅ ${i.texto}`, ['Desfazer', () => A.lista(i.id, 'reabrir')]);
  }

  async function querPresente(i) {
    const r = await A.presente(i.id, i.data);
    const p = r && r.status === 200 && r.dados.presente;
    aviso(p ? `🎁 Presente até ${V.dataCurta(p.data)}` : `Não deu para anotar o presente: ${erroDe(r)}`);
  }

  async function reabrir(o) {
    forcado.set(chaveDe(o), false);
    desenhar();
    const r = await A.reabrir(o.id, o.ocorrencia);
    if (!r || r.erro || r.status !== 200) {
      forcado.delete(chaveDe(o));
      desenhar();
      aviso(`Não deu para reabrir: ${(r && (r.erro || (r.dados && r.dados.erro))) || 'erro'}`);
    }
  }

  async function marcar(o) {
    if (feitoDe(o)) return reabrir(o);
    forcado.set(chaveDe(o), true);
    desenhar();
    const r = await A.feito(o.id, o.ocorrencia);
    if (!r || r.erro || r.status !== 200) {
      forcado.delete(chaveDe(o));
      desenhar();
      aviso(`Não deu para marcar: ${(r && (r.erro || (r.dados && r.dados.erro))) || 'erro'}`);
      return;
    }
    const { pontos, placar } = r.dados;
    aviso(pontos ? `✅ +${pontos} pontos · score ${placar.score}` : '✅ Feito', ['Desfazer', () => reabrir(o)]);
  }

  $('anotar').addEventListener('submit', async (e) => {
    e.preventDefault();
    const campo = $('texto');
    const t = campo.value.trim();
    if (!t) return;
    campo.disabled = true;
    const r = await A.anotar(t);
    campo.disabled = false;
    const a = V.anotado(r);
    if (a.ok) campo.value = '';
    if (a.lista && a.lista.length) aviso(a.texto, ['Desfazer', () => Promise.all(a.lista.map((x) => A.lista(x.id, 'apagar')))]);
    else if (a.item) {
      const desfazer = ['Desfazer', () => A.apagar(a.item.id)];
      if (a.presente) aviso(a.texto, ['🎁 Sim', () => querPresente(a.item)], desfazer);
      else aviso(a.texto, desfazer);
    } else aviso(a.texto);
    campo.focus();
  });

  $('ocultar').addEventListener('click', () => A.ocultar());
  $('recolher').addEventListener('click', alternarDia);

  // ---------- Seções ----------

  function secaoAgora(d, ms, tz) {
    const partes = [];
    if (d.emCurso && d.emCurso.fim > ms) {
      const e = V.emCurso(d.emCurso, ms, tz);
      partes.push(el('section', { class: 'bloco destaque' }, el('h2', {}, 'Agora'), el('div', { class: 'grande', title: e.titulo }, e.titulo), el('div', { class: 'sub' }, `${e.ate} · `, el('strong', {}, e.falta))));
    }
    if (d.proximo && d.proximo.inicio > ms) {
      const p = V.proximo(d.proximo, ms, tz);
      partes.push(
        el(
          'section',
          { class: 'bloco destaque' },
          el('h2', {}, 'Próximo'),
          el('div', { class: 'grande', title: p.titulo }, p.titulo),
          el('div', { class: 'sub' }, `${p.quando} · `, el('strong', {}, p.falta)),
          p.sair && el('div', { class: p.sairJa ? 'sair ja' : 'sair' }, p.sairJa ? `🚶 Hora de sair (era ${p.sair})` : `🚶 Sair às ${p.sair}`),
        ),
      );
    }
    if (!partes.length && !MESA) partes.push(el('section', { class: 'bloco destaque' }, el('h2', {}, 'Próximo'), el('div', { class: 'vazio' }, 'Nada marcado nos próximos 7 dias.')));
    return partes;
  }

  function secaoBarra(d, ms, tz) {
    const [h, m] = V.horaDe(ms, tz).split(':').map(Number);
    const agoraMin = d.hoje === V.dataDe(ms, tz) ? h * 60 + m : -1;
    const comp = d.blocos.filter((b) => b.tipo === 'compromisso');
    const b = V.barra(comp, agoraMin);
    const barra = el('div', { class: 'barra', role: 'img', 'aria-label': `Hoje: ${comp.length} compromisso(s)` }, el('div', { class: 'trilho' }));
    for (const x of b.blocos) {
      const e = el('div', { class: x.ate <= agoraMin ? 'bl passou' : 'bl', title: `${hhmm(x.de)}–${hhmm(x.ate)} ${x.titulo}` });
      e.style.left = `${x.x}%`;
      e.style.width = `${x.w}%`;
      barra.append(e);
    }
    for (const mk of b.marcas) {
      if (mk.x < 4 || mk.x > 96) continue;
      const e = el('span', { class: 'marca' }, `${mk.h}h`);
      e.style.left = `${mk.x}%`;
      barra.append(e);
    }
    if (b.agora !== null) {
      const e = el('div', { class: 'agora', title: `agora, ${hhmm(agoraMin)}` });
      e.style.left = `${b.agora}%`;
      barra.append(e);
    }
    return el('section', { class: 'bloco' }, barra);
  }

  function caixa(o) {
    const feito = feitoDe(o);
    return el('button', {
      class: 'caixa',
      type: 'button',
      role: 'checkbox',
      'aria-checked': feito ? 'true' : 'false',
      'aria-label': feito ? `Reabrir ${o.titulo}` : `Marcar feito: ${o.titulo}`,
      title: feito ? 'Reabrir' : 'Feito',
      onclick: () => marcar(o),
    });
  }

  function linhaTarefa(o, meta, metaClasse, dica) {
    const feito = feitoDe(o);
    return el(
      'div',
      { class: feito ? 'linha feito' : 'linha' },
      caixa(o),
      el('span', { class: 'titulo', title: o.titulo }, o.titulo),
      meta && el('span', { class: metaClasse ? `meta ${metaClasse}` : 'meta', title: dica }, meta),
    );
  }

  function secaoHoje(d, ms) {
    const itens = [...d.compromissosHoje, ...d.atividadesHoje].sort((a, b) => (a.hora || '99:99').localeCompare(b.hora || '99:99'));
    const s = el('section', { class: 'bloco' }, el('h2', {}, 'Hoje'));
    if (!itens.length) {
      s.append(el('div', { class: 'vazio' }, 'Nada para hoje.'));
      return s;
    }
    for (const o of itens.slice(0, max.hoje)) {
      if (o.tipo === 'atividade') s.append(linhaTarefa(o, o.hora));
      else {
        const passou = o.fim !== null && o.fim <= ms;
        s.append(el('div', { class: passou ? 'linha passou' : 'linha' }, el('span', { class: 'hora' }, o.hora || 'dia'), el('span', { class: 'titulo', title: o.titulo }, o.titulo)));
      }
    }
    if (itens.length > max.hoje) s.append(el('div', { class: 'mais' }, `+${itens.length - max.hoje} no bot`));
    return s;
  }

  function secaoAtrasadas(d) {
    if (!d.atrasadas.length) return null;
    const s = el('section', { class: 'bloco' }, el('h2', {}, 'Atrasadas'));
    for (const o of d.atrasadas.slice(0, max.atrasadas)) {
      const p = V.prazo(d.hoje, o.ocorrencia);
      s.append(linhaTarefa(o, p.curto, 'atraso', p.texto));
    }
    if (d.atrasadas.length > max.atrasadas) s.append(el('div', { class: 'mais' }, `+${d.atrasadas.length - max.atrasadas} no bot`));
    return s;
  }

  // Tarefa: caixa de feito e o prazo. Compromisso: a hora no lugar da caixa
  // (como em "Hoje") e quanto falta.
  function secaoProximos(d) {
    const lista = (d.proximos || d.proximasAtividades || []).slice(0, max.proximos);
    if (!lista.length) return null;
    const s = el('section', { class: 'bloco' }, el('h2', {}, 'Próximos'));
    for (const o of lista) {
      const p = V.prazo(d.hoje, o.ocorrencia);
      const classe = p.urgente ? 'perto' : null;
      if (o.tipo === 'atividade') {
        s.append(linhaTarefa(o, p.curto, classe, p.texto));
        continue;
      }
      s.append(
        el(
          'div',
          { class: 'linha' },
          el('span', { class: 'hora' }, o.hora || 'dia'),
          el('span', { class: 'titulo', title: o.titulo }, o.titulo),
          el('span', { class: classe ? `meta ${classe}` : 'meta', title: `${V.dataCurta(o.ocorrencia)}${o.hora ? `, ${o.hora}` : ''}` }, p.curto),
        ),
      );
    }
    return s;
  }

  const marca = (cat, apagada) => el('span', { class: apagada ? `tipo ${cat} apagada` : `tipo ${cat}`, 'aria-hidden': 'true' });

  // Semanas de segunda a domingo. Tocar num dia mostra os itens dele na aba Dia.
  function secaoCalendario(d, ms) {
    if (!d.calendario) return null;
    const grade = el('div', { class: 'grade' }, ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'].map((x) => el('span', { class: 'sem' }, x)));
    for (const c of V.calendario(d.calendario, d.hoje, d.feriados, ms).flat()) {
      if (c.fora) {
        grade.append(el('span', {}));
        continue;
      }
      const classes = ['dia', c.hoje && 'hoje', c.passou && 'passou', c.feriado && 'feriado', c.data === diaEscolhido && 'escolhido'].filter(Boolean).join(' ');
      grade.append(
        el(
          'button',
          { class: classes, type: 'button', title: c.dica, 'aria-label': c.dica.replaceAll('\n', ', '), 'aria-pressed': c.data === diaEscolhido ? 'true' : 'false', onclick: () => escolherDia(c.data) },
          el('span', { class: 'num' }, String(c.dia), c.mes && el('small', {}, c.mes)),
          el('span', { class: 'marcas' }, c.marcas.map((m) => marca(m.cat, m.apagada)), c.mais > 0 && el('small', {}, `+${c.mais}`)),
        ),
      );
    }
    return el('section', { class: 'bloco calendario' }, grade, el('div', { class: 'legenda' }, V.TIPOS.map((t) => el('span', {}, marca(t.cat), t.nome))));
  }

  /** Os itens do dia tocado no calendário. */
  function secaoDiaEscolhido(d, ms) {
    const n = V.diasEntre(d.hoje, diaEscolhido);
    const quando = n === 1 ? 'amanhã' : n === -1 ? 'ontem' : n > 0 ? `em ${n} dias` : `há ${-n} dias`;
    const s = el(
      'section',
      { class: 'bloco' },
      el('h2', { class: 'com-volta' }, `${V.dataCurta(diaEscolhido)} · ${quando}`, el('button', { type: 'button', class: 'volta', onclick: () => escolherDia(diaEscolhido) }, 'voltar a hoje')),
    );
    const f = (d.feriados || []).find((x) => x.data === diaEscolhido);
    if (f) s.append(el('div', { class: 'sub' }, `🎉 ${f.nome}${f.facultativo ? ' (ponto facultativo)' : ''}`));
    const itens = V.itensDoDia(d.calendario, diaEscolhido);
    if (!itens.length) s.append(el('div', { class: 'vazio' }, 'Nada neste dia.'));
    const cabem = max.hoje + 2;
    for (const o of itens.slice(0, cabem)) {
      const linha =
        o.tipo === 'atividade'
          ? linhaTarefa(o, o.hora)
          : el('div', { class: V.resolvido(o, d.hoje, ms) ? 'linha passou' : 'linha' }, el('span', { class: 'hora' }, o.hora || 'dia'), el('span', { class: 'titulo', title: o.titulo }, o.titulo));
      linha.append(marca(o.cat));
      s.append(linha);
    }
    if (itens.length > cabem) s.append(el('div', { class: 'mais' }, `+${itens.length - cabem} no bot`));
    return s;
  }

  function secaoLista(d) {
    const itens = d.lista || [];
    const s = el('section', { class: 'bloco' });
    if (!itens.length && MESA && origami === d.hoje) {
      const o = desenho(window.Marca.origami(), 'origami');
      o.append(el('span', {}, 'Nada pendente'));
      s.append(o);
      return s;
    }
    if (!itens.length) s.append(el('div', { class: 'vazio' }, 'Nada na lista. Anote algo sem data, como "comprar café".'));
    for (const i of itens.slice(0, max.lista)) {
      const feito = listaFeita.has(i.id);
      s.append(
        el(
          'div',
          { class: feito ? 'linha feito' : 'linha' },
          el('button', { class: 'caixa', type: 'button', role: 'checkbox', 'aria-checked': feito ? 'true' : 'false', 'aria-label': `Resolvido: ${i.texto}`, title: 'Resolvido', onclick: () => !feito && marcarLista(i) }),
          el('span', { class: 'titulo', title: i.texto }, i.texto),
        ),
      );
    }
    if (itens.length > max.lista) s.append(el('div', { class: 'mais' }, `+${itens.length - max.lista} no /lista do bot`));
    return s;
  }

  function abas(d) {
    const n = (d.lista || []).length;
    const uma = (qual, ...rotulo) => el('button', { type: 'button', role: 'tab', class: 'aba', 'aria-selected': aba === qual ? 'true' : 'false', onclick: () => abrirAba(qual) }, ...rotulo);
    return el('div', { class: 'abas', role: 'tablist' }, uma('dia', 'Dia'), uma('lista', 'Lista', n > 0 && el('span', { class: 'conta' }, String(n))));
  }

  /** As abas e o que está aberto nelas. */
  function secoesDasAbas(d, ms) {
    if (aba === 'lista') return [abas(d), secaoLista(d)];
    if (diaEscolhido && d.calendario) return [abas(d), secaoDiaEscolhido(d, ms)];
    return [abas(d), secaoHoje(d, ms), secaoAtrasadas(d), secaoProximos(d)];
  }

  function secaoResumo(d, ms) {
    return el('section', { class: 'bloco' }, el('h2', {}, 'Hoje'), el('button', { class: 'resumo', type: 'button', title: 'Mostrar as listas do dia', onclick: alternarDia }, V.resumoDia(d, ms)));
  }

  function secaoPlacar(pl) {
    const W = 132;
    const H = 76;
    const cx = 66;
    const cy = 68;
    const r = 54;
    const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: 111, height: 64, role: 'img', 'aria-label': `Score ${pl.score} de 100, no ${pl.faixa}` });
    for (const f of V.FAIXAS) {
      const de = f.de === 0 ? 0 : f.de + 0.7;
      const ate = f.ate === 100 ? 100 : f.ate - 0.7;
      g.append(svg('path', { d: V.arco(cx, cy, r, de, ate), class: f.faixa === pl.faixa ? `zona ${f.faixa} atual` : `zona ${f.faixa}` }));
    }
    const [x, y] = V.ponto(cx, cy, r - 14, V.angulo(pl.score));
    g.append(svg('line', { x1: cx, y1: cy, x2: x, y2: y, class: 'agulha' }), svg('circle', { cx, cy, r: 4.5, class: 'eixo-agulha' }));
    const v = V.variacao(pl.variacao);
    return el(
      'section',
      { class: 'bloco' },
      el('h2', {}, 'Placar'),
      el(
        'div',
        { class: 'placar' },
        g,
        el(
          'div',
          {},
          el('div', { class: 'score' }, String(pl.score)),
          el('div', { class: 'faixa' }, el('span', { class: `ponto ${pl.faixa}` }), `no ${pl.faixa}`),
          el('div', { class: v.sinal > 0 ? 'var sobe' : 'var' }, v.seta ? `${v.seta} ${v.texto}` : v.texto),
          el('div', { class: 'var' }, `${pl.pontosSemana} pontos em 7 dias`),
        ),
      ),
    );
  }

  // ---------- Modo mesa ----------

  const blocos = (pct, total = 14) => el('span', { class: 'blocos', 'aria-hidden': 'true' }, Array.from({ length: total }, (_, i) => el('i', { class: i < V.acesos(pct, total) ? 'on' : null })));
  /** Etiquetas de letreiro, em japonês: agenda, lista, economia e telas. */
  const JP = { agenda: '予定', lista: 'リスト', brasil: '経済', paineis: '画面' };
  const quadro = (nome, classe, ...filhos) =>
    el('section', { class: `quadro ${classe}` }, el('h2', { class: 'nome' }, nome, el('span', { class: 'jp', lang: 'ja', 'aria-hidden': 'true' }, JP[classe])), ...filhos);

  function quadroBrasil(d, m) {
    if (!estado.brasil) return null;
    if (!m) return quadro('Brasil', 'brasil', el('div', { class: 'vazio' }, 'Buscando os dados do Banco Central…'));
    const dol = V.dolar(m, d.hoje);
    const partes = [];
    if (dol && max.traco) {
      const W = 130;
      const H = 30;
      const pts = V.linha(dol.serie, W, H);
      const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': `Dólar, ${dol.faixa}` });
      g.append(svg('polyline', { points: pts.map((p) => p.join()).join(' '), class: 'fio' }), svg('circle', { cx: pts.at(-1)[0], cy: pts.at(-1)[1], r: 3, class: 'fim' }));
      partes.push(
        el('div', { class: 'cx dolar', title: `Dólar PTAX, venda. ${dol.faixa}` }, el('div', {}, el('label', {}, 'Dólar PTAX'), el('strong', {}, dol.valor), el('small', {}, dol.variacao)), el('div', { class: 'traco' }, g, el('small', {}, dol.faixa))),
      );
    }
    const caixa = (x) => el('div', { class: 'cx', title: x.dica }, el('label', {}, x.rotulo), el('strong', {}, x.valor), x.sub && el('small', {}, x.sub));
    if (max.traco) {
      const c = V.brasil(m);
      if (c.length) partes.push(el('div', { class: 'caixas' }, c.map(caixa)));
      const f = V.focus(m);
      if (f) partes.push(el('label', { class: 'focus' }, `Focus para ${f.ano}`), el('div', { class: 'caixas' }, f.itens.map((x) => el('div', { class: 'cx', title: x.dica }, el('label', {}, x.rotulo), el('b', {}, x.valor)))));
    } else {
      partes.push(el('div', { class: 'caixas' }, V.brasilCurto(m, d.hoje).map(caixa)));
    }
    const s = quadro('Brasil', 'brasil', ...partes);
    const completo = (estado.paineis || []).find((p) => /macro/i.test(p.nome));
    if (completo) s.querySelector('.nome').append(el('button', { class: 'abrir', type: 'button', title: `Abrir: ${completo.nome}`, onclick: () => A.abrir(completo.id) }, 'abrir ›'));
    return s;
  }

  /** Duas abas no mesmo espaço: um botão por atalho da pasta de atalhos, ou os últimos arquivos. */
  let abaFichas = 'paineis';
  try {
    if (localStorage.getItem('abaFichas') === 'arquivos') abaFichas = 'arquivos';
  } catch {
    // sem armazenamento: começa nos painéis
  }
  function verFichas(qual) {
    abaFichas = qual;
    try {
      localStorage.setItem('abaFichas', qual);
    } catch {
      // só não lembra na próxima vez
    }
    desenhar();
  }
  /** Os ícones do que se abre daqui. Um clique, como na barra do topo. */
  function filaModulos() {
    const um = (qual, nome, dica, fn) => {
      const b = el('button', { class: 'modulo', type: 'button', title: `${nome}: ${dica}`, onclick: fn });
      b.innerHTML = window.Marca.icone(qual);
      if (max.modulos) b.append(nome);
      else b.setAttribute('aria-label', nome);
      return b;
    };
    return el(
      'div',
      { class: max.modulos ? 'modulos' : 'modulos curto' },
      um('busca', 'Procurar', 'livro, arquivo, painel, programa ou anotação (Ctrl+Alt+P)', () => A.lancador()),
      um('pasta', 'Arquivos', 'últimos arquivos e pastas', () => A.arquivos()),
      um('livro', 'Biblioteca', 'livros e artigos, abrir e procurar dentro (Ctrl+Alt+L)', () => A.livros()),
      estado.terminal && um('claude', 'Claude', 'terminal com o Claude, na pasta do projeto (Ctrl+Alt+T)', () => A.terminal()),
      estado.code && um('code', 'VS Code', 'divide a tela com as outras janelas', () => A.code()),
      estado.r && um('r', 'R', 'console do R, com os gráficos ao lado (Ctrl+Alt+R)', () => A.r()),
      estado.git && um('git', 'Git', 'o que mudou, commit e histórico (Ctrl+Alt+G)', () => A.git()),
      // Na fila curta só cabem sete; estes dois continuam no lançador e na bandeja.
      estado.rstudio && max.modulos && um('rstudio', 'RStudio', 'divide a tela com as outras janelas', () => A.rstudio()),
      (estado.fundos || []).length > 0 && (max.modulos || !estado.git) && um('fundo', 'Fundo', 'próximo plano de fundo', () => A.proximoFundo()),
    );
  }
  function quadroPaineis() {
    const p = estado.paineis || [];
    const r = estado.recentes || [];
    if (!max.paineis) return null;
    if (!(p.length || r.length)) return quadro('Módulos', 'paineis', filaModulos());
    const qual = !p.length || (abaFichas === 'arquivos' && r.length) ? 'arquivos' : 'paineis';
    const fichas = qual === 'arquivos' ? r.map((x) => el('button', { class: 'ficha', type: 'button', title: `${x.nome}\n${x.onde}`, onclick: () => A.abrirRecente(x.id) }, x.nome)) : p.map((x) => el('button', { class: x.parada ? 'ficha parada' : 'ficha', type: 'button', title: x.parada ? `${x.nome}: sem atualizar desde ${V.dataCurta(x.parada)}` : `Abrir: ${x.nome}`, onclick: () => A.abrir(x.id) }, x.parada ? `⚠ ${x.nome}` : x.nome));
    const s = quadro('', 'paineis', max.modulos && filaModulos(), el('div', { class: 'fichas' }, fichas));
    const titulo = (id, texto) => el('button', { class: 'titulo-aba', type: 'button', role: 'tab', 'aria-selected': qual === id ? 'true' : 'false', onclick: () => verFichas(id) }, texto);
    s.querySelector('.nome').replaceChildren(...[p.length && titulo('paineis', 'Painéis'), r.length && titulo('arquivos', 'Arquivos')].filter(Boolean));
    if (!max.modulos) s.querySelector('.nome').append(filaModulos());
    return s;
  }

  /** O placar numa linha; o termômetro continua no widget do canto. */
  function linhaPlacar(pl) {
    const v = V.variacao(pl.variacao);
    const dica = `Score ${pl.score}, no ${pl.faixa}; ${v.seta}${v.texto}; ${pl.pontosSemana} pontos em 7 dias`;
    return el('div', { class: 'medida placar-linha', title: dica }, el('label', {}, 'Score'), blocos(pl.score), el('span', { class: 'valor' }, el('span', { class: `ponto ${pl.faixa}` }), el('b', {}, String(pl.score)), v.seta && el('small', {}, `${v.seta}${Math.abs(pl.variacao)}`)));
  }

  function montarMesa(d, ms, tz) {
    const situacao = estado.offline && estado.desde ? el('span', { class: 'alerta', title: estado.erro || '' }, `⚠ dados de ${V.horaDe(estado.desde, tz)}`) : null;
    const fer = V.linhaFeriado(d.feriados, V.dataDe(ms, tz));
    // Dia sem nada: uma linha basta, e sobra lugar para o que vem depois.
    const livre = !d.atividadesHoje.length && !d.compromissosHoje.length;
    const doDia = diaEscolhido && d.calendario ? [secaoDiaEscolhido(d, ms)] : [...secaoAgora(d, ms, tz), max.horas && d.blocos.some((b) => b.tipo === 'compromisso') && secaoBarra(d, ms, tz), livre ? null : secaoHoje(d, ms), secaoAtrasadas(d), secaoProximos(d)];
    const agenda = quadro('Agenda', 'agenda', secaoCalendario(d, ms), fer && el('div', { class: 'sub feriado-linha' }, fer.texto), livre && !diaEscolhido && el('div', { class: 'sub feriado-linha' }, 'Hoje: nada marcado'), ...doDia, d.placar && linhaPlacar(d.placar));
    if (situacao) agenda.querySelector('.nome').append(situacao);
    agenda.querySelector('.nome').append(el('button', { class: 'minimizar', type: 'button', title: 'Minimizar a agenda: as janelas abertas usam a tela toda. Volta clicando na barra ou com Ctrl+Alt+A', 'aria-label': 'Minimizar a agenda', onclick: () => A.minimizar() }, '–'));
    const n = (d.lista || []).length;
    const lista = quadro(n ? `Lista ${n}` : 'Lista', 'lista', secaoLista(d));
    return [agenda, lista, quadroBrasil(d, estado.macro), quadroPaineis()].filter(Boolean);
  }

  // A tela ou a barra de tarefas mudou de tamanho: refaz a conta do que cabe.
  if (MESA) window.addEventListener('resize', () => estado && desenhar());

  function telaEntrar() {
    const campo = el('input', { inputmode: 'numeric', maxlength: '6', placeholder: '000000', 'aria-label': 'Código de 6 dígitos' });
    const erro = el('div', { class: 'erro' });
    const f = el(
      'form',
      { class: 'bloco entrar', autocomplete: 'off' },
      el('h2', {}, 'Ligar o widget'),
      el('div', { class: 'sub' }, 'Mande /entrar ao bot no Telegram e digite aqui o código de 6 dígitos.'),
      el('div', { class: 'linha' }, campo, el('button', { type: 'submit' }, 'Entrar')),
      erro,
    );
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      erro.textContent = '';
      const r = await A.entrar(campo.value);
      if (r && r.erro) erro.textContent = r.erro;
    });
    return f;
  }

  // ---------- Desenho ----------

  function desenhar() {
    const ms = agora();
    const d = estado && estado.dados;
    const tz = (d && d.tz) || 'America/Sao_Paulo';
    $('relogio').textContent = V.horaDe(ms, tz);
    $('data').textContent = V.dataCurta(V.dataDe(ms, tz));

    const sit = $('situacao');
    sit.className = '';
    if (!estado || estado.relogioFixo) sit.textContent = estado ? 'ensaio' : '';
    else if (estado.offline && estado.desde) {
      sit.textContent = `sem conexão · dados de ${V.horaDe(estado.desde, tz)}`;
      sit.className = 'alerta';
      sit.title = estado.erro || '';
    } else if (estado.desde) sit.textContent = `atualizado ${V.horaDe(estado.desde, tz)}`;
    else sit.textContent = estado.semAgenda ? '' : 'buscando…';

    const fer = $('feriado');
    const lf = d ? V.linhaFeriado(d.feriados, V.dataDe(ms, tz)) : null;
    fer.hidden = !lf;
    fer.textContent = lf ? lf.texto : '';
    fer.className = lf && lf.hoje ? 'hoje' : '';

    const rec = $('recolher');
    rec.textContent = recolhido ? '▾' : '▴';
    rec.title = recolhido ? 'Mostrar as listas do dia' : 'Recolher as listas do dia';
    rec.setAttribute('aria-label', rec.title);
    rec.setAttribute('aria-expanded', recolhido ? 'false' : 'true');

    for (const folga of MESA ? FOLGAS_MESA : FOLGAS) {
      max = folga;
      conteudo.replaceChildren(...montar(d, ms, tz));
      if (cabeNaTela()) break;
    }
    medir();
  }

  function montar(d, ms, tz) {
    const partes = [];
    const semAgenda = Boolean(estado && estado.semAgenda);
    $('anotar').hidden = semAgenda;
    if (estado && estado.erroConfig) partes.push(el('section', { class: 'bloco' }, el('div', { class: 'erro' }, estado.erroConfig)));
    else if (semAgenda && !MESA) partes.push(el('section', { class: 'bloco' }, el('div', { class: 'vazio' }, 'A agenda não está ligada no config.json.')));
    if (estado && estado.entrar) partes.push(telaEntrar());
    if (d && MESA) partes.push(...montarMesa(d, ms, tz));
    else if (d) {
      partes.push(
        ...secaoAgora(d, ms, tz),
        secaoBarra(d, ms, tz),
        secaoCalendario(d, ms),
        ...(recolhido ? [secaoResumo(d, ms)] : secoesDasAbas(d, ms)),
        d.placar && secaoPlacar(d.placar),
      );
    } else if (estado && !estado.entrar && !semAgenda) {
      partes.push(el('section', { class: 'bloco' }, el('div', { class: 'vazio' }, estado.erro ? `Sem conexão e sem dados salvos (${estado.erro}).` : 'Buscando a agenda…')));
    }
    // Sem os dados da agenda, o resto do painel continua.
    if (!d && MESA && estado) partes.push(quadroBrasil({ hoje: V.dataDe(ms, tz) }, estado.macro), quadroPaineis());
    return partes.filter(Boolean);
  }

  // Quebra de linha ou fonte que chega depois também muda a altura.
  new ResizeObserver(medir).observe($('raiz'));

  A.aoMudar((s) => {
    verOrigami(estado, s);
    estado = s;
    forcado.clear();
    listaFeita.clear();
    if (diaEscolhido && s.dados && s.dados.calendario && (diaEscolhido < s.dados.calendario.de || diaEscolhido > s.dados.calendario.ate)) diaEscolhido = null;
    desenhar();
  });

  Promise.all([A.estado(), A.recolhido()]).then(([s, r]) => {
    estado = s;
    if (s.tela && s.tela.origami) origami = s.dados.hoje;
    else verOrigami(null, s);
    recolhido = r && !MESA;
    if (s.tela) {
      aba = s.tela.aba || 'dia';
      diaEscolhido = s.tela.dia || null;
    }
    desenhar();
    requestAnimationFrame(() => requestAnimationFrame(() => A.pronto()));
  });

  // Relógio e contagens andam sozinhos; não redesenha com alguém digitando no painel.
  setInterval(() => {
    if (!conteudo.contains(document.activeElement)) desenhar();
  }, 15_000);
})();
