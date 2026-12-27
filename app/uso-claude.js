// Quanto do limite do Claude já foi usado, na sessão de 5 horas e na semana, e
// onde o ritmo atual termina. Os números vêm do próprio Claude Code: ele os passa
// à linha de status (scripts/linha-claude.cjs), que os guarda num arquivo.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const MIN = 60_000;
const HORA = 60 * MIN;
const JANELAS = { sessao: { campo: 'five_hour', dura: 5 * HORA }, semana: { campo: 'seven_day', dura: 7 * 24 * HORA } };
/** Antes disso o ritmo ainda não diz nada: 30 min da sessão, cerca de 17 h da semana. */
const CEDO = 0.1;
/** Duas leituras da mesma janela podem trazer a hora de zerar com segundos de diferença. */
const MESMA = 10 * MIN;

const ARQUIVO = process.env.TYRELL_USO || path.join(process.env.LOCALAPPDATA || '', 'tyrell', 'uso-claude.json');
const valida = (j) => j && Number.isFinite(j.usado) && j.usado >= 0 && Number.isFinite(j.zera);

/**
 * O caminho da janela, em pontos inteiros [instante, %]. Num trecho parado bastam
 * o primeiro e o último, então nunca passa de uns 200 pontos.
 */
function trilha(pontos, usado, agora) {
  const p = [agora, Math.round(usado)];
  const n = pontos.length;
  const parado = n > 1 && pontos[n - 1][1] === p[1] && pontos[n - 2][1] === p[1];
  return [...(parado ? pontos.slice(0, -1) : pontos), p];
}
const pontosDe = (j) => (Array.isArray(j.pontos) ? j.pontos : [[j.lido, Math.round(j.usado)]]);

/**
 * Junta a leitura nova à guardada. Uma sessão parada do Claude repete números
 * velhos: na mesma janela vale o maior, e janela mais antiga não volta.
 */
function juntar(guardado, limites, agora) {
  const r = {};
  for (const [nome, { campo }] of Object.entries(JANELAS)) {
    const l = limites?.[campo];
    const novo = l && { usado: Number(l.used_percentage), zera: Number(l.resets_at) * 1000, lido: agora };
    const antes = valida(guardado?.[nome]) ? guardado[nome] : null;
    if (!valida(novo)) r[nome] = antes;
    else if (!antes || novo.zera > antes.zera + MESMA) r[nome] = { ...novo, pontos: trilha([], novo.usado, agora) };
    else r[nome] = novo.zera < antes.zera - MESMA || novo.usado < antes.usado ? antes : { ...novo, pontos: trilha(pontosDe(antes), novo.usado, agora) };
  }
  return r;
}

function lerArquivo(arquivo = ARQUIVO) {
  try {
    return JSON.parse(fs.readFileSync(arquivo, 'utf8'));
  } catch {
    return null;
  }
}
/** Grava ao lado e troca: quem lê nunca pega o arquivo pela metade. */
function guardar(limites, agora = Date.now(), arquivo = ARQUIVO) {
  const novo = juntar(lerArquivo(arquivo), limites, agora);
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  const ao = `${arquivo}.${process.pid}`;
  fs.writeFileSync(ao, JSON.stringify(novo));
  fs.renameSync(ao, arquivo);
}

/**
 * { usado, projecao, cheioEm, comeco, zera, lido, pontos } de cada janela, ou null. A projeção
 * supõe o ritmo médio desde o começo da janela; `cheioEm` só quando passa de 100%.
 */
function resumo(guardado, agora) {
  const r = {};
  for (const [nome, { dura }] of Object.entries(JANELAS)) {
    const j = guardado?.[nome];
    if (!valida(j) || j.zera <= agora) {
      r[nome] = null; // zerou: até o Claude responder de novo, não há número
      continue;
    }
    const comeco = j.zera - dura;
    // O ritmo vai até a última leitura: depois dela não se sabe o que foi usado.
    const passou = Math.min(Math.max(j.lido, comeco), agora) - comeco;
    const daParaVer = passou / dura >= CEDO;
    const projecao = daParaVer ? Math.round((j.usado * dura) / passou) : null;
    r[nome] = { usado: Math.round(j.usado), projecao, cheioEm: projecao > 100 && j.usado < 100 ? comeco + (passou * 100) / j.usado : null, comeco, zera: j.zera, lido: j.lido, pontos: pontosDe(j).filter(([t]) => t >= comeco) };
  }
  return r;
}

module.exports = { ARQUIVO, guardar, juntar, lerArquivo, resumo };
