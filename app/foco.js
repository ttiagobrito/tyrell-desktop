// O cronômetro de foco, sem Electron: só as contas. O tempo é o do relógio, então
// fechar e reabrir o Tyrell não atrapalha a contagem.
'use strict';

const MINUTO = 60_000;
/** Os tempos dos botões; pelo lançador, "foco 40" aceita qualquer um até o maior. */
const TEMPOS = [25, 50];
const MAIOR = 180;

/** { total, corrido, desde }: `corrido` até a última pausa; `desde` é quando voltou a correr, ou null. */
function comecar(minutos, agora) {
  if (!Number.isInteger(minutos) || minutos < 1 || minutos > MAIOR) return null;
  return { total: minutos * MINUTO, corrido: 0, desde: agora };
}
const passou = (f, agora) => Math.min(f.total, f.corrido + (f.desde === null ? 0 : Math.max(0, agora - f.desde)));

/** Pausa se está correndo; continua se está parado. */
const alternar = (f, agora) => ({ ...f, corrido: passou(f, agora), desde: f.desde === null ? agora : null });

/** O que as telas mostram. `resta` em segundos inteiros, para cima: começa em 25:00 e só acaba em 0:00. */
function retrato(f, agora) {
  if (!f) return null;
  const p = passou(f, agora);
  return { minutos: Math.round(f.total / MINUTO), resta: Math.ceil((f.total - p) / 1000), fracao: p / f.total, parado: f.desde === null, acabou: p >= f.total };
}

/** O que estava guardado no disco, se ainda vale: um cronômetro que acabou com o Tyrell fechado não volta. */
function retomar(x, agora) {
  const numero = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
  if (!x || !numero(x.total) || x.total < MINUTO || x.total > MAIOR * MINUTO || !numero(x.corrido) || !(x.desde === null || numero(x.desde))) return null;
  const f = { total: x.total, corrido: x.corrido, desde: x.desde };
  return passou(f, agora) < f.total ? f : null;
}

/** "foco" ou "foco 40" no lançador: os minutos pedidos, ou null. */
function pedido(texto) {
  const m = /^foco\s+(\d{1,3})(\s*(m|min|minutos?))?$/i.exec(String(texto).trim());
  const n = m && Number(m[1]);
  return n >= 1 && n <= MAIOR ? n : null;
}

module.exports = { TEMPOS, alternar, comecar, pedido, retomar, retrato };
