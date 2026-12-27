// Números do Brasil para o painel: SGS e pesquisa Focus, as duas fontes
// abertas do Banco Central. Roda no processo principal, de hora em hora.
// Cada número é independente: se um falhar, fica o último que veio.
'use strict';

// O SGS entrega no máximo 20 valores por consulta.
const SGS = { dolar: [1, 20], selic: [432, 1], ipca12: [13522, 1], desemprego: [24369, 1] };
const FOCUS = { IPCA: 'ipca', Selic: 'selic', 'Câmbio': 'cambio', 'PIB Total': 'pib' };

const urlSgs = (codigo, n) => `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${codigo}/dados/ultimos/${n}?formato=json`;

/** Até junho, a expectativa para o ano corrente; de julho em diante, para o seguinte. */
const anoFocus = (hoje) => Number(hoje.slice(0, 4)) + (Number(hoje.slice(5, 7)) > 6 ? 1 : 0);

function urlFocus(ano) {
  const quais = Object.keys(FOCUS).map((i) => `Indicador eq '${i}'`).join(' or ');
  const filtro = `(${quais}) and baseCalculo eq 0 and DataReferencia eq '${ano}'`;
  return `https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata/ExpectativasMercadoAnuais?$top=20&$orderby=Data%20desc&$format=json&$select=Indicador,Data,Mediana&$filter=${encodeURIComponent(filtro)}`;
}

/** [{ data: '18/12/2026', valor: '5.68' }] → [{ data: '2026-12-18', valor: 5.68 }], só o que é número. */
function lerSgs(resposta) {
  if (!Array.isArray(resposta)) return [];
  return resposta
    .map((x) => ({ data: String(x.data).split('/').reverse().join('-'), valor: Number(x.valor) }))
    .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.data) && Number.isFinite(x.valor));
}

/** A mediana mais recente de cada indicador, ou null se não veio nenhuma. */
function lerFocus(resposta, ano) {
  const r = { ano, data: null };
  for (const x of (resposta && resposta.value) || []) {
    const k = FOCUS[x.Indicador];
    if (!k || r[k] !== undefined || !Number.isFinite(x.Mediana)) continue;
    r[k] = x.Mediana;
    if (!r.data || x.Data > r.data) r.data = x.Data;
  }
  return r.data ? r : null;
}

async function json(url, buscar) {
  const r = await buscar(url, { signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

/** Junta o que veio agora com o que já havia. `em` só anda se algo veio. */
async function buscarMacro(antes, hoje, agoraMs, buscar = fetch) {
  const novo = { ...(antes || {}) };
  let vieram = 0;
  const ano = anoFocus(hoje);
  await Promise.allSettled([
    ...Object.entries(SGS).map(async ([nome, [codigo, n]]) => {
      const s = lerSgs(await json(urlSgs(codigo, n), buscar));
      if (!s.length) return;
      novo[nome] = nome === 'dolar' ? { data: s.at(-1).data, valor: s.at(-1).valor, serie: s.map((x) => x.valor) } : s.at(-1);
      vieram++;
    }),
    (async () => {
      const f = lerFocus(await json(urlFocus(ano), buscar), ano);
      if (!f) return;
      novo.focus = f;
      vieram++;
    })(),
  ]);
  if (vieram) novo.em = agoraMs;
  return { macro: novo.em ? novo : null, completo: vieram === Object.keys(SGS).length + 1 };
}

module.exports = { buscarMacro, lerSgs, lerFocus, anoFocus, urlFocus };
