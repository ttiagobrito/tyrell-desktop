// Contas e textos do painel, sem DOM: o widget usa no navegador (window.Vista)
// e os testes usam pelo require. Datas 'AAAA-MM-DD' são do fuso da agenda;
// instantes são ms UTC.
(function (raiz) {
  'use strict';

  const MIN = 60_000;
  const DIA = 86_400_000;
  const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

  /**
   * O dia em que a lista chegou a zero, para o origami. Vale quando ela tinha itens
   * e acabou; lista que já amanheceu vazia não conta. `antes` e `depois`: quantos itens.
   */
  const diaDoOrigami = (antes, depois, hoje, guardado) => (depois > 0 ? null : antes > 0 ? hoje : guardado === hoje ? guardado : null);

  /** Uso do Claude na barra: { texto: '23%', ou '64›138%' se a projeção passa do limite, dica, linhas, alerta }. `j` vem do uso-claude.js. */
  function usoClaude(qual, j, agoraMs, tz) {
    if (!j) return null;
    const quando = (ms) => (dataDe(ms, tz) === dataDe(agoraMs, tz) ? `às ${horaDe(ms, tz)}` : `${dataCurta(dataDe(ms, tz))} às ${horaDe(ms, tz)}`);
    const linhas = [
      j.projecao === null ? { texto: 'Cedo demais para projetar' } : { texto: `Termina em ${j.projecao}% neste ritmo`, demais: j.projecao > 100 },
      j.cheioEm && { texto: `Chega a 100% ${quando(j.cheioEm)}`, demais: true },
      { texto: `Zera ${quando(j.zera)}` },
      { texto: `Última leitura ${quando(j.lido)}` },
    ].filter(Boolean);
    const dica = [`Claude, ${qual === 'sessao' ? 'sessão de 5 horas' : 'semana'}: ${j.usado}% usado`, ...linhas.map((l) => l.texto)].join('\n');
    return { texto: j.projecao === null || j.projecao <= 100 ? `${j.usado}%` : `${j.usado}›${j.projecao}%`, dica, linhas, alerta: j.usado >= 100 || j.projecao > 100 };
  }

  /** O que a agenda respondeu a uma anotação: { ok, texto } e o que dá para desfazer (`lista` ou `item`). */
  function anotado(r) {
    if (r && r.status === 422) return { ok: false, texto: 'Faltou dizer quando (ex.: amanhã, 15/12, sexta).' };
    if (!r || r.status !== 201) return { ok: false, texto: `Não deu para anotar: ${(r && (r.erro || (r.dados && r.dados.erro))) || 'erro'}` };
    const i = r.dados;
    if (i.lista) return { ok: true, lista: i.lista, texto: i.lista.length ? `📝 Na lista: ${i.lista.map((x) => x.texto).join(', ')}` : `Já estava na lista: ${i.repetidos.join(', ')}` };
    const quando = `${i.titulo} · ${dataCurta(i.data)}${i.hora ? ` ${i.hora}` : ''}`;
    return { ok: true, item: i, presente: Boolean(i.perguntaPresente), texto: i.perguntaPresente ? `🎉 ${quando}. Precisa de presente?` : `📌 ${quando}` };
  }

  /** Dias de calendário de `de` até `ate` (datas locais). */
  function diasEntre(de, ate) {
    return Math.round((Date.parse(ate + 'T00:00:00Z') - Date.parse(de + 'T00:00:00Z')) / DIA);
  }

  /** 'qua 09/12' */
  function dataCurta(data) {
    const d = new Date(data + 'T12:00:00Z');
    return `${SEMANA[d.getUTCDay()]} ${data.slice(8, 10)}/${data.slice(5, 7)}`;
  }

  /** 'HH:MM' de um instante, no fuso da agenda. */
  function horaDe(ms, tz) {
    return new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz }).format(ms);
  }

  /** Data local 'AAAA-MM-DD' de um instante. */
  function dataDe(ms, tz) {
    return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: tz }).format(ms);
  }

  /** '5 min', '1 h 20 min', '3 h', '2 dias'. Arredonda para cima: "em 1 min" até o fim. */
  function duracao(ms) {
    const m = Math.max(1, Math.ceil(ms / MIN));
    if (m < 60) return `${m} min`;
    if (m < 24 * 60) {
      const h = Math.floor(m / 60);
      const r = m % 60;
      return r ? `${h} h ${r} min` : `${h} h`;
    }
    const d = Math.round(m / (24 * 60));
    return d === 1 ? '1 dia' : `${d} dias`;
  }

  /**
   * O próximo compromisso, para o topo do widget.
   * `sair`: hora de sair, quando o item tem deslocamento.
   */
  function proximo(oc, agoraMs, tz) {
    const quando = dataDe(oc.inicio, tz) === dataDe(agoraMs, tz) ? 'hoje' : dataCurta(oc.ocorrencia);
    const r = { titulo: oc.titulo, quando: `${quando} ${horaDe(oc.inicio, tz)}`, falta: `em ${duracao(oc.inicio - agoraMs)}`, sair: null, sairJa: false };
    if (oc.deslocamento_min) {
      const sairMs = oc.inicio - oc.deslocamento_min * MIN;
      r.sair = horaDe(sairMs, tz);
      r.sairJa = sairMs <= agoraMs;
    }
    return r;
  }

  /** Compromisso em andamento: 'até 12:30 (faltam 25 min)'. */
  function emCurso(oc, agoraMs, tz) {
    return { titulo: oc.titulo, ate: `até ${horaDe(oc.fim, tz)}`, falta: `faltam ${duracao(oc.fim - agoraMs)}` };
  }

  /**
   * Prazo de uma tarefa, visto de hoje. `curto` vai na linha (cabe ao lado do
   * título); `texto` vai na dica do mouse. `urgente`: hoje, amanhã ou vencida.
   */
  function prazo(hoje, data) {
    const n = diasEntre(hoje, data);
    if (n < -1) return { curto: `há ${-n} dias`, texto: `atrasada há ${-n} dias (${dataCurta(data)})`, urgente: true, atrasada: true };
    if (n === -1) return { curto: 'ontem', texto: `venceu ontem (${dataCurta(data)})`, urgente: true, atrasada: true };
    if (n === 0) return { curto: 'hoje', texto: 'prazo hoje', urgente: true, atrasada: false };
    if (n === 1) return { curto: 'amanhã', texto: `prazo amanhã (${dataCurta(data)})`, urgente: true, atrasada: false };
    return { curto: `${n} dias`, texto: `prazo ${dataCurta(data)} · faltam ${n} dias`, urgente: false, atrasada: false };
  }

  /**
   * Barra do dia: janela de horas (no mínimo 7h–23h, alarga para caber os
   * blocos), posições em % e o marcador de agora.
   */
  function barra(blocos, agoraMin) {
    let de = 7 * 60;
    let ate = 23 * 60;
    for (const b of blocos) {
      de = Math.min(de, Math.floor(b.de / 60) * 60);
      ate = Math.max(ate, Math.ceil(b.ate / 60) * 60);
    }
    const pct = (m) => ((Math.min(ate, Math.max(de, m)) - de) / (ate - de)) * 100;
    const marcas = [];
    for (let h = Math.ceil(de / 180) * 3; h * 60 <= ate; h += 3) marcas.push({ h, x: pct(h * 60) });
    return {
      de,
      ate,
      marcas,
      blocos: blocos.map((b) => ({ ...b, x: pct(b.de), w: Math.max(0.8, pct(b.ate) - pct(b.de)) })),
      agora: agoraMin >= de && agoraMin <= ate ? pct(agoraMin) : null,
    };
  }

  // ---------- Termômetro (semicírculo) ----------

  /** Ângulo do ponteiro: 0 → 180° (esquerda), 100 → 0° (direita). */
  const angulo = (score) => 180 - (Math.min(100, Math.max(0, score)) / 100) * 180;

  /** Ponto no círculo (y para baixo, como no SVG). */
  function ponto(cx, cy, r, graus) {
    const a = (graus * Math.PI) / 180;
    return [+(cx + r * Math.cos(a)).toFixed(2), +(cy - r * Math.sin(a)).toFixed(2)];
  }

  /** Arco do score `a` ao score `b` (a < b), para um <path>. */
  function arco(cx, cy, r, a, b) {
    const [x0, y0] = ponto(cx, cy, r, angulo(a));
    const [x1, y1] = ponto(cx, cy, r, angulo(b));
    return `M ${x0} ${y0} A ${r} ${r} 0 0 1 ${x1} ${y1}`;
  }

  /** As três faixas do score (as mesmas do núcleo: <40, <70, resto). */
  const FAIXAS = [
    { de: 0, ate: 40, faixa: 'vermelho' },
    { de: 40, ate: 70, faixa: 'amarelo' },
    { de: 70, ate: 100, faixa: 'verde' },
  ];

  /** 'Score 74 · ↑3 na semana' em pedaços, para pintar a seta à parte. */
  function variacao(v) {
    if (v > 0) return { seta: '↑', texto: `${v} na semana`, sinal: 1 };
    if (v < 0) return { seta: '↓', texto: `${-v} na semana`, sinal: -1 };
    return { seta: '', texto: 'estável na semana', sinal: 0 };
  }

  /**
   * Uma linha no lugar das listas, quando o dia está recolhido:
   * '3 pendentes · 1 atrasada · prazo em 7 dias' (o prazo é o da próxima tarefa).
   */
  function resumoDia(d, agoraMs) {
    const pend =
      d.atividadesHoje.filter((o) => !o.feito).length + d.compromissosHoje.filter((o) => o.fim === null || o.fim > agoraMs).length;
    const partes = [pend ? `${pend} ${pend > 1 ? 'pendentes' : 'pendente'}` : 'nada pendente'];
    const n = d.atrasadas.length;
    if (n) partes.push(`${n} ${n > 1 ? 'atrasadas' : 'atrasada'}`);
    const prox = (d.proximos || d.proximasAtividades || []).find((o) => o.tipo === 'atividade');
    if (prox) {
      const c = prazo(d.hoje, prox.ocorrencia).curto;
      partes.push(c === 'amanhã' ? 'prazo amanhã' : `prazo em ${c}`);
    }
    return partes.join(' · ');
  }

  /**
   * Linha do feriado sob a data: '🎉 Feriado: Natal' no dia, e
   * 'Próximo feriado: sex 25/12 · Natal' quando faltam até 7 dias.
   */
  function linhaFeriado(feriados, hoje) {
    const f = (feriados || []).find((x) => x.data >= hoje);
    if (!f) return null;
    const nome = f.facultativo ? `${f.nome} (ponto facultativo)` : f.nome;
    if (f.data === hoje) return { hoje: true, texto: `🎉 Feriado: ${nome}` };
    if (diasEntre(hoje, f.data) <= 7) return { hoje: false, texto: `Próximo feriado: ${dataCurta(f.data)} · ${nome}` };
    return null;
  }

  // ---------- Calendário (os dias em volta de hoje, em semanas) ----------

  const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

  /** Os tipos na ordem da legenda. Cada um tem cor e formato (widget.css). */
  const TIPOS = [
    { cat: 'compromisso', nome: 'compromisso' },
    { cat: 'evento', nome: 'evento' },
    { cat: 'tarefa', nome: 'tarefa' },
    { cat: 'repete', nome: 'repete' },
  ];
  const MAX_MARCAS = 3;

  const maisDias = (data, n) => new Date(Date.parse(data + 'T00:00:00Z') + n * DIA).toISOString().slice(0, 10);

  /** O que já foi feito ou já passou fica apagado. Tarefa vencida em aberto, não. */
  function resolvido(o, hoje, agoraMs) {
    if (o.feito) return true;
    return o.tipo === 'compromisso' && (o.ocorrencia < hoje || (o.fim !== null && o.fim <= agoraMs));
  }

  /** Itens de um dia, com hora primeiro. */
  function itensDoDia(cal, data) {
    return cal.itens.filter((o) => o.ocorrencia === data).sort((a, b) => (a.hora || '99:99').localeCompare(b.hora || '99:99'));
  }

  /**
   * Semanas de segunda a domingo que cobrem o intervalo. Cada dia:
   * { data, dia, mes, fora, hoje, passou, feriado, marcas, mais, dica }.
   * `mes` vem no primeiro dia do intervalo e no dia 1.
   */
  function calendario(cal, hoje, feriados, agoraMs) {
    const dow = (data) => (new Date(data + 'T12:00:00Z').getUTCDay() + 6) % 7; // 0 = segunda
    const semanas = [];
    const ordem = (o) => TIPOS.findIndex((t) => t.cat === o.cat);
    for (let seg = maisDias(cal.de, -dow(cal.de)); seg <= cal.ate; seg = maisDias(seg, 7)) {
      semanas.push(
        Array.from({ length: 7 }, (_, k) => {
          const data = maisDias(seg, k);
          if (data < cal.de || data > cal.ate) return { data, fora: true };
          const itens = itensDoDia(cal, data);
          const f = (feriados || []).find((x) => x.data === data);
          const marcas = [...itens]
            .sort((a, b) => resolvido(a, hoje, agoraMs) - resolvido(b, hoje, agoraMs) || ordem(a) - ordem(b))
            .map((o) => ({ cat: o.cat, apagada: resolvido(o, hoje, agoraMs) }));
          return {
            data,
            fora: false,
            dia: Number(data.slice(8)),
            mes: data === cal.de || data.endsWith('-01') ? MESES[Number(data.slice(5, 7)) - 1] : null,
            hoje: data === hoje,
            passou: data < hoje,
            feriado: f ? f.nome : null,
            marcas: marcas.length > MAX_MARCAS ? marcas.slice(0, MAX_MARCAS - 1) : marcas,
            mais: marcas.length > MAX_MARCAS ? marcas.length - MAX_MARCAS + 1 : 0,
            dica: [
              `${dataCurta(data)}${f ? ` · ${f.nome}` : ''}`,
              ...itens.map((o) => `${o.hora ? `${o.hora} ` : ''}${o.titulo}${o.feito ? ' ✓' : ''}`),
            ].join('\n'),
          };
        }),
      );
    }
    return semanas;
  }

  // ---------- Modo mesa: números do Brasil e barra do topo ----------

  const numero = (v, casas = 2) => v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
  const mesDe = (data) => MESES[Number(data.slice(5, 7)) - 1];

  /** O dólar e a variação sobre o dia útil anterior. A seta não tem cor: subir não é bom nem ruim. */
  function dolar(macro, hoje) {
    const d = macro && macro.dolar;
    if (!d) return null;
    const ant = d.serie.length > 1 ? d.serie[d.serie.length - 2] : null;
    const v = ant ? (d.valor / ant - 1) * 100 : 0;
    const seta = Math.abs(v) < 0.05 ? '=' : v > 0 ? '▲' : '▼';
    return {
      valor: numero(d.valor),
      seta,
      variacao: `${seta} ${numero(Math.abs(v), 1)}% ${d.data === hoje ? 'hoje' : `em ${d.data.slice(8)}/${d.data.slice(5, 7)}`}`,
      faixa: `${d.serie.length} dias úteis: ${numero(Math.min(...d.serie))} a ${numero(Math.max(...d.serie))}`,
      serie: d.serie,
    };
  }

  /** As caixinhas do bloco Brasil: { rotulo, valor, dica }. Só entra o que há. */
  function brasil(macro) {
    const m = macro || {};
    const c = [];
    if (m.selic) c.push({ rotulo: 'Selic', valor: numero(m.selic.valor), dica: 'Meta da Selic, % ao ano' });
    if (m.ipca12) c.push({ rotulo: `IPCA ${mesDe(m.ipca12.data)}`, valor: numero(m.ipca12.valor), dica: `IPCA acumulado em 12 meses até ${mesDe(m.ipca12.data)}/${m.ipca12.data.slice(0, 4)}, %` });
    if (m.desemprego) c.push({ rotulo: `Desemp. ${mesDe(m.desemprego.data)}`, valor: numero(m.desemprego.valor, 1), dica: `Taxa de desocupação, trimestre até ${mesDe(m.desemprego.data)}/${m.desemprego.data.slice(0, 4)}, %` });
    return c;
  }

  /**
   * Quatro caixinhas numa linha só: o número de hoje e, embaixo, a mediana do
   * Focus para o ano que vem. O desemprego não está no Focus: leva o mês.
   */
  function brasilCurto(macro, hoje) {
    const m = macro || {};
    const f = m.focus || {};
    const sub = (v) => (v === undefined ? null : `${f.ano}: ${numero(v)}`);
    const foco = (v) => (v === undefined ? '' : `. Focus para ${f.ano}: ${numero(v)} (${dataCurta(f.data)})`);
    const d = dolar(macro, hoje);
    const c = [];
    if (d) c.push({ rotulo: 'Dólar', valor: d.valor, sub: sub(f.cambio), dica: `Dólar PTAX, venda: ${d.variacao}. ${d.faixa}${foco(f.cambio)}` });
    const de = { Selic: f.selic, IPCA: f.ipca };
    for (const x of brasil(macro)) {
      const [rotulo, mes] = x.rotulo.split(' ');
      c.push({ rotulo, valor: x.valor, sub: rotulo in de ? sub(de[rotulo]) : mes, dica: x.dica + foco(de[rotulo]) });
    }
    return c;
  }

  function focus(macro) {
    const f = macro && macro.focus;
    if (!f) return null;
    const itens = [['IPCA', f.ipca, '%'], ['Selic', f.selic, '% ao ano, fim do ano'], ['Câmbio', f.cambio, 'R$ por dólar, fim do ano'], ['PIB', f.pib, '%']];
    return { ano: f.ano, em: dataCurta(f.data), itens: itens.filter((x) => x[1] !== undefined).map(([rotulo, v, un]) => ({ rotulo, valor: numero(v), dica: `Focus para ${f.ano}, mediana de ${dataCurta(f.data)}, ${un}` })) };
  }

  /** Pontos da linha do dólar numa caixa de w × h. Série parada vira uma reta no meio. */
  function linha(serie, w, h, folga = 3) {
    const lo = Math.min(...serie);
    const hi = Math.max(...serie);
    return serie.map((v, i) => [
      +(folga + (i * (w - 2 * folga)) / Math.max(1, serie.length - 1)).toFixed(1),
      +(hi === lo ? h / 2 : h - folga - ((v - lo) / (hi - lo)) * (h - 2 * folga)).toFixed(1),
    ]);
  }

  /**
   * O meio da barra do topo: o que está em curso, senão o próximo compromisso,
   * senão o próximo item. `alerta`: hora de sair, ou faltam até 15 min.
   */
  function textoBarra(d, ms, tz) {
    if (d.emCurso && d.emCurso.fim > ms) {
      const e = emCurso(d.emCurso, ms, tz);
      return { texto: `Agora: ${e.titulo} · ${e.falta}`, alerta: false };
    }
    if (d.proximo && d.proximo.inicio > ms) {
      const p = proximo(d.proximo, ms, tz);
      if (p.sairJa) return { texto: `Hora de sair: ${p.titulo} · ${p.quando}`, alerta: true };
      return { texto: `${p.titulo} · ${p.quando} · ${p.sair ? `sair às ${p.sair}` : p.falta}`, alerta: d.proximo.inicio - ms <= 15 * MIN };
    }
    const o = (d.proximos || [])[0];
    if (o) return { texto: `${o.titulo} · ${dataCurta(o.ocorrencia)}${o.hora ? ` ${o.hora}` : ''} · ${prazo(d.hoje, o.ocorrencia).curto}`, alerta: false };
    return { texto: 'Nada marcado', alerta: false };
  }

  /** Quantos de `total` blocos acender. Acima de zero, pelo menos um. */
  const acesos = (pct, total) => (pct <= 0 ? 0 : Math.min(total, Math.max(1, Math.round((pct / 100) * total))));

  const Vista = { numero, dolar, brasil, brasilCurto, focus, linha, textoBarra, acesos, TIPOS, maisDias, resolvido, itensDoDia, calendario, diaDoOrigami, usoClaude, anotado, diasEntre, dataCurta, horaDe, dataDe, duracao, proximo, emCurso, prazo, barra, angulo, ponto, arco, FAIXAS, variacao, resumoDia, linhaFeriado };
  if (typeof module === 'object' && module.exports) module.exports = Vista;
  else raiz.Vista = Vista;
})(typeof window === 'undefined' ? globalThis : window);
