// Linha de status do Claude Code: guarda os limites de uso para a barra do Tyrell
// e passa a vez à linha de status de antes, com a mesma entrada.
//   node linha-claude.cjs [comando da linha de antes...]
// Falha daqui nunca apaga a linha: no pior caso, só o número deixa de atualizar.
'use strict';
const { spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { guardar } = require('../app/uso-claude.js');

const entrada = readFileSync(0);
let limites = null;
try {
  limites = JSON.parse(entrada).rate_limits;
  if (limites) guardar(limites);
} catch {
  // entrada estranha ou disco ocupado
}
const [programa, ...resto] = process.argv.slice(2);
if (programa) {
  const r = spawnSync(programa, resto, { input: entrada, stdio: ['pipe', 'inherit', 'ignore'], windowsHide: true });
  process.exitCode = r.status ?? 1;
} else {
  const p = (l) => (Number.isFinite(l?.used_percentage) ? `${Math.round(l.used_percentage)}%` : '–');
  process.stdout.write(`5h ${p(limites?.five_hour)} · semana ${p(limites?.seven_day)}`);
}
