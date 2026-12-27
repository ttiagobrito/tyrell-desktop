// O traçado do uso, sessão e semana no mesmo gráfico: linha cheia até a última
// leitura, tracejado até onde o ritmo termina e o limite no alto. Cada janela
// ocupa a largura toda, do começo até zerar: 5 horas e 7 dias ficam comparáveis.
// Só desenho: quem sabe os números é a página.
(function (raiz) {
  'use strict';

  /** O alto do gráfico, em %: sobra um respiro acima do limite para ver a projeção estourar. */
  const TETO = 116;
  const n = (v) => Number(v.toFixed(1));

  /** Instante e % em pontos de uma caixa { x, y, l, a }. */
  function escala(j, c) {
    return {
      x: (ms) => n(c.x + c.l * Math.min(1, Math.max(0, (ms - j.comeco) / (j.zera - j.comeco)))),
      y: (pct) => n(c.y + c.a * (1 - Math.min(TETO, Math.max(0, pct)) / TETO)),
    };
  }

  /** As linhas do uso, em caminhos de SVG. `ritmo` é null quando ainda é cedo para projetar. */
  function caminhos(j, c) {
    const e = escala(j, c);
    const pontos = [[j.comeco, 0], ...j.pontos].map(([t, p]) => [e.x(t), e.y(p)]);
    const uso = `M${pontos.map((p) => p.join(' ')).join('L')}`;
    const fim = pontos.at(-1);
    let ritmo = null;
    if (j.projecao !== null && j.usado < 100) {
      // Passou do teto: a linha para na altura dele, sem mudar a inclinação.
      const [t0, p0] = j.pontos.at(-1);
      const corte = j.projecao > TETO ? (TETO - p0) / (j.projecao - p0) : 1;
      ritmo = `M${fim.join(' ')}L${e.x(t0 + (j.zera - t0) * corte)} ${e.y(p0 + (j.projecao - p0) * corte)}`;
    }
    return { uso, area: `${uso}L${fim[0]} ${e.y(0)}L${e.x(j.comeco)} ${e.y(0)}z`, ritmo, fim, limite: e.y(100), e };
  }

  /** A semana primeiro: a sessão, que muda mais, fica por cima. */
  const JANELAS = ['semana', 'sessao'];
  function linhas(claude, c, r) {
    const prontas = JANELAS.map((q) => [q, claude && claude[q]]).filter(([, j]) => j && j.pontos && j.pontos.length);
    const p = prontas.map(([q, j]) => ({ q, j, ...caminhos(j, c) }));
    return [
      ...p.filter((x) => x.q === 'sessao').map((x) => `<path class="area" d="${x.area}"/>`),
      ...p.filter((x) => x.ritmo).map((x) => `<path class="ritmo ${x.q}" d="${x.ritmo}"/>`),
      ...p.map((x) => `<path class="uso ${x.q}" d="${x.uso}"/>`),
      ...p.filter((x) => x.j.cheioEm).map((x) => `<circle class="cheio" cx="${x.e.x(x.j.cheioEm)}" cy="${x.limite}" r="${n(r * 1.15)}"/>`),
      ...p.map((x) => `<circle class="ponta ${x.q}" cx="${x.fim[0]}" cy="${x.fim[1]}" r="${r}"/>`),
    ].join('');
  }
  const UM = { comeco: 0, zera: 1 };

  /** O gráfico da barra: só as linhas. */
  function miudo(claude) {
    const c = { x: 1, y: 1, l: 42, a: 16 };
    return `<svg viewBox="0 0 44 18" aria-hidden="true"><path class="eixo" d="M1 17H43"/><path class="limite" d="M1 ${escala(UM, c).y(100)}H43"/>${linhas(claude, c, 1.6)}</svg>`;
  }

  /** O gráfico aberto. */
  function grande(claude) {
    const [L, A] = [430, 200];
    const c = { x: 34, y: 4, l: L - 38, a: 174 };
    const e = escala(UM, c);
    const base = e.y(0);
    const grade = [0, 25, 50, 75, 100]
      .map((p) => `<path class="${p === 100 ? 'limite' : p ? 'grade' : 'eixo'}" d="M${c.x} ${e.y(p)}H${c.x + c.l}"/>${p % 50 ? '' : `<text x="${c.x - 5}" y="${e.y(p) + 4}" text-anchor="end">${p}%</text>`}`)
      .join('');
    const tempo = [0.25, 0.5, 0.75].map((u) => `<path class="grade" d="M${e.x(u)} ${c.y}V${base}"/>`).join('');
    const texto = (u, t, onde) => `<text x="${e.x(u)}" y="${base + 16}" text-anchor="${onde}">${t}</text>`;
    return `<svg viewBox="0 0 ${L} ${A}" aria-hidden="true"><defs><linearGradient id="roxo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="r0"/><stop offset="1" class="r1"/></linearGradient></defs><rect class="tela" x="${c.x}" y="${c.y}" width="${c.l}" height="${c.a}"/>${tempo}${grade}${texto(0, 'começo', 'start')}${texto(0.5, 'metade do tempo', 'middle')}${texto(1, 'zera', 'end')}${linhas(claude, c, 3.6)}</svg>`;
  }

  const Grafico = { caminhos, miudo, grande };
  if (typeof module !== 'undefined' && module.exports) module.exports = Grafico;
  else raiz.Grafico = Grafico;
})(typeof window === 'undefined' ? globalThis : window);
