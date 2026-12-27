// O progresso da abertura, sem janela: quais módulos já responderam e quando a
// tela pode sair. Módulo que falha conta como visto, mas não como interligado.
'use strict';

/** Tempos em ms: o mínimo evita um clarão; o máximo é a promessa de não atrasar ninguém. */
const MINIMO = 1_800;
const MAXIMO = 4_000;
const RESPIRO = 500;

/** `modulos`: [[id, nome, texto enquanto carrega]]. `aoMudar(quadro)` e `aoFim(motivo)`. */
function criarEtapas(modulos, { aoMudar = () => {}, aoFim = () => {} } = {}) {
  const vistos = new Map();
  let acabou = false;
  let podeSair = false;
  let saida = null;
  const quadro = () => {
    const falta = modulos.find(([id]) => !vistos.has(id));
    const ligados = [...vistos.values()].filter(Boolean).length;
    const falhas = modulos.filter(([id]) => vistos.get(id) === false).map(([, nome]) => nome);
    return { vistos: vistos.size, ligados, total: modulos.length, texto: falta ? `${falta[1]}: ${falta[2]}` : falhas.length ? `Sem resposta: ${falhas.join(', ')}` : 'Tudo pronto' };
  };
  const fim = (motivo) => {
    if (acabou) return;
    acabou = true;
    for (const t of [minimo, maximo, saida]) clearTimeout(t);
    aoFim(motivo);
  };
  const sairSePuder = () => {
    if (!acabou && podeSair && vistos.size === modulos.length) saida ??= setTimeout(() => fim('pronto'), RESPIRO);
  };
  const minimo = setTimeout(() => ((podeSair = true), sairSePuder()), MINIMO - RESPIRO);
  const maximo = setTimeout(() => fim('tempo'), MAXIMO);
  return {
    quadro,
    /** O módulo respondeu; `ok` falso: tentou e não conseguiu. A primeira resposta vale. */
    pronto(id, ok = true) {
      if (acabou || vistos.has(id) || !modulos.some(([m]) => m === id)) return;
      vistos.set(id, ok);
      aoMudar(quadro());
      sairSePuder();
    },
    fechar: () => fim('pessoa'),
  };
}

module.exports = { criarEtapas, MINIMO, MAXIMO };
