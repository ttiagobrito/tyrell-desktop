// Divisão da tela entre as janelas, como nos gerenciadores de janelas do Linux:
// uma ocupa tudo; duas, lado a lado; três, uma à esquerda e duas à direita;
// quatro, 2 x 2; daí em diante, duas colunas. A mais nova fica por último.
'use strict';

/** Retângulos inteiros que cobrem `area` sem se sobrepor, com `folga` entre eles. */
function dividir(area, n, folga = 8) {
  if (n <= 0) return [];
  const colunas = n === 1 ? [1] : [Math.floor(n / 2), Math.ceil(n / 2)];
  const fatias = (ini, tam, k) =>
    Array.from({ length: k }, (_, i) => {
      const util = tam - folga * (k - 1);
      const a = Math.round((util * i) / k) + folga * i;
      const b = Math.round((util * (i + 1)) / k) + folga * i;
      return [ini + a, b - a];
    });
  const r = [];
  fatias(area.x, area.width, colunas.length).forEach(([x, width], c) => {
    for (const [y, height] of fatias(area.y, area.height, colunas[c])) r.push({ x, y, width, height });
  });
  return r;
}

module.exports = { dividir };
