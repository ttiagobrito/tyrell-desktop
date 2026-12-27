// O medidor de anéis do cronômetro de foco: sobem com o tempo que passou. O que
// passou é âmbar, o anel de agora é vermelho, e o que falta fica apagado.
(function (raiz) {
  'use strict';
  const QUANTOS = 12;

  /** Largura de cada anel, de baixo para cima: abre no meio e fecha no topo. */
  const raio = (i) => 46 + 58 * Math.sin((Math.PI * (i + 1.2)) / (QUANTOS + 1.4));

  /** `fracao` de 0 a 1. `parado`: o anel de agora perde o vermelho. */
  function desenho(fracao, parado = false) {
    const f = Math.min(1, Math.max(0, Number(fracao) || 0));
    const cheios = Math.floor(f * QUANTOS + 1e-9);
    let s = '';
    for (let i = 0; i < QUANTOS; i++) {
      const y = 196 - i * 15;
      const rx = raio(i);
      const elipse = (classe, mais = '') => `<ellipse class="${classe}" cx="130" cy="${y}" rx="${rx.toFixed(1)}" ry="${(rx * 0.2).toFixed(1)}" pathLength="100"${mais}/>`;
      if (i < cheios) s += elipse('foi');
      else s += elipse(i === cheios && f > 0 && !parado ? 'trilho' : 'falta');
      if (i === cheios && f > 0) s += elipse(parado ? 'agora parado' : 'agora', ` stroke-dasharray="${((f * QUANTOS - cheios) * 100).toFixed(1)} 100"`);
    }
    return `<svg viewBox="0 0 260 226" aria-hidden="true"><path class="eixo" d="M130 6V214"/>${s}</svg>`;
  }

  const Aneis = { QUANTOS, desenho };
  if (typeof module !== 'undefined' && module.exports) module.exports = Aneis;
  else raiz.Aneis = Aneis;
})(typeof window === 'undefined' ? globalThis : window);
