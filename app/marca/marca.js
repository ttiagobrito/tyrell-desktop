// A marca Tyrell num lugar só: pirâmide, letreiro, origami e ícones dos módulos.
// Serve às páginas (window.Marca) e ao processo principal (require), que desenha
// a bandeja sem arquivo de imagem. As cores das páginas estão em cores.css.
(function (raiz) {
  'use strict';

  const AMBAR = '#ff9d45';
  const SOMBRA = '#9a4f1c';
  const LUZ = '#ffd9a0';

  // ---------- Pirâmide: quatro lajes, luz pela esquerda, sombra à direita ----------

  /** Topo e base de cada laje, numa caixa de 100 de largura. */
  const LAJES = [[22, 31], [34, 44], [47, 58], [61, 74]];
  /** No tamanho da bandeja, três lajes mais grossas: quatro virariam um borrão. */
  const LAJES_MIUDAS = [[12, 30], [37, 53], [60, 77]];
  const meia = (y) => 13 + (y - 22) * 0.62;
  const quina = (y) => 50 + meia(y) * 0.3;
  const claro = ([a, b]) => [[50 - meia(a), a], [quina(a), a], [quina(b), b], [50 - meia(b), b]];
  const escuro = ([a, b]) => [[quina(a), a], [50 + meia(a), a], [50 + meia(b), b], [quina(b), b]];
  const pontos = (q) => q.map((p) => p.map((n) => n.toFixed(2)).join()).join(' ');

  /** As janelas acesas da fachada, sempre as mesmas. */
  function janelas([a, b]) {
    let s = '';
    let k = 7;
    for (let y = a + 1.4; y < b - 1; y += 1.9) {
      for (let x = 50 - meia(y) + 1.5; x < 50 + meia(y) - 1.5; x += 1.7) {
        k = (k * 73 + 41) % 997;
        if (x > quina(y) - 1.2 && x < quina(y) + 0.6) continue;
        const acesa = k % 5 === 0;
        s += `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width=".75" height=".8" fill="${acesa ? (k % 3 ? '#ffe9c4' : '#9ff0f2') : '#3a1a08'}" opacity="${acesa ? 1 : 0.6}"/>`;
      }
    }
    return s;
  }

  /** `grande`: com janelas e o feixe de luz, para a abertura. */
  function piramide(grande = false) {
    const feixe = grande
      ? `<defs><linearGradient id="feixe" x1="0" y1="1" x2="0" y2="0"><stop stop-color="${LUZ}"/><stop offset="1" stop-color="${AMBAR}" stop-opacity="0"/></linearGradient></defs><polygon points="46,21 54,21 62,-20 38,-20" fill="url(#feixe)" opacity=".55"/><rect x="49.2" y="-20" width="1.6" height="41" fill="url(#feixe)"/>`
      : `<rect x="48.6" y="4" width="2.8" height="15" fill="${LUZ}"/>`;
    const lajes = LAJES.map((l) => `<polygon points="${pontos(claro(l))}" fill="${AMBAR}"/><polygon points="${pontos(escuro(l))}" fill="${SOMBRA}"/>${grande ? janelas(l) : ''}`).join('');
    return `<svg viewBox="${grande ? '0 -20 100 98' : '0 2 100 76'}" aria-hidden="true">${feixe}${lajes}</svg>`;
  }

  // ---------- Bandeja ----------

  const dentro = (q, x, y) => {
    let d = false;
    for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
      const [xi, yi] = q[i];
      const [xj, yj] = q[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) d = !d;
    }
    return d;
  };
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

  /** N x N pixels em BGRA pré-multiplicado, como o Electron pede no Windows. */
  function pixels(N) {
    const formas = [
      { q: [[47, 0], [53, 0], [53, 9], [47, 9]], cor: rgb(LUZ) },
      ...LAJES_MIUDAS.flatMap((l) => [{ q: claro(l), cor: rgb(AMBAR) }, { q: escuro(l), cor: rgb(SOMBRA) }]),
    ];
    const SS = 5; // amostras por eixo, para borda suave
    const acum = new Float64Array(N * N * 4);
    const lado = 98 / N; // a pirâmide tem 95 de largura e 77 de altura
    for (let i = 0; i < N * N * SS * SS; i++) {
      const px = i % (N * SS);
      const py = Math.floor(i / (N * SS));
      const x = 1 + ((px + 0.5) / SS) * lado;
      const y = -10.5 + ((py + 0.5) / SS) * lado;
      const f = formas.find((g) => dentro(g.q, x, y));
      if (!f) continue;
      const o = (Math.floor(py / SS) * N + Math.floor(px / SS)) * 4;
      acum[o] += f.cor[2];
      acum[o + 1] += f.cor[1];
      acum[o + 2] += f.cor[0];
      acum[o + 3] += 255;
    }
    return Uint8Array.from(acum, (v) => Math.round(v / (SS * SS)));
  }

  // ---------- Letreiro em estêncil, como o das cadeiras do filme ----------

  const LETRAS = {
    T: 'M0 5H28M36 5H64M32 5V60',
    Y: 'M2 2L25 28M62 2L32 34V60',
    R: 'M5 60V0M13 5H42Q58 5 58 19T42 33H13M36 36L58 60',
    E: 'M5 0V60M13 5H54M13 30H48M13 55H54',
    L: 'M5 0V60M13 55H52',
    C: 'M58 14Q48 5 34 5M26 6Q5 9 5 30T26 54M34 55Q48 55 58 46',
    O: 'M29 5Q5 7 5 30T29 55M37 5Q61 7 61 30T37 55',
    P: 'M5 60V0M13 5H42Q58 5 58 19T42 33H13',
  };
  function letreiro() {
    let x = 0;
    let g = '';
    for (const l of 'TYRELL CORP') {
      if (l === ' ') {
        x += 34;
        continue;
      }
      g += `<path d="${LETRAS[l]}" transform="translate(${x} 0)"/>`;
      x += l === 'L' ? 68 : l === 'E' ? 72 : 82;
    }
    g += `<path d="M0 55H9" transform="translate(${x - 6} 0)"/>`;
    return `<svg viewBox="-2 -2 ${x + 8} 64" fill="none" stroke="#f1e6d8" stroke-width="9" role="img" aria-label="Tyrell Corp.">${g}</svg>`;
  }

  // ---------- Origami: o unicórnio de papel prateado do Gaff ----------

  const PAPEL = ['#fff1dc', '#d9cfc6', '#a9a6a8', '#6d6c74', '#8a7f7a'];
  const FACETAS = [
    ['22,58 8,64 3,92 15,74', 2],
    ['62,48 76,20 64,29', 3],
    ['28,74 44,73 35,88', 3],
    ['28,74 35,88 25,106 20,106 26,88', 1],
    ['38,73 50,73 45,89 49,106 43,106 38,89', 4],
    ['22,58 52,52 40,73', 0],
    ['22,58 40,73 28,74', 3],
    ['52,52 54,73 40,73', 2],
    ['52,52 68,46 81,64', 1],
    ['52,52 81,64 54,73', 4],
    ['62,48 81,64 84,31', 2],
    ['62,48 84,31 76,20', 0],
    ['80,19 85,17 80,6', 1],
    ['76,20 88,16 84,31', 3],
    ['88,16 105,34 84,31', 0],
    ['105,34 98,39 84,31', 4],
    ['87,16 92,20 110,-6', 0],
    ['66,68 75,66 74,106 69,106', 1],
    ['75,66 81,64 78,106 74,106', 4],
    ['76,66 84,58 101,72 95,78', 2],
    ['95,78 101,72 95,93 92,92', 0],
  ];
  const origami = () =>
    `<svg viewBox="0 -8 114 116" aria-hidden="true">${FACETAS.map(([q, c]) => `<polygon points="${q}" fill="${PAPEL[c]}" stroke="#2a2220" stroke-width=".35" stroke-linejoin="round"/>`).join('')}</svg>`;

  // ---------- Ícones: âmbar no contorno, ciano no que está ativo ----------

  const ICONES = {
    agenda: '<path d="M4 6h16v14H4zM4 10h16"/><path class="c" d="M8 3v4M16 3v4M8 14h3"/>',
    pasta: '<path d="M3 6h7l2 3h9v10H3z"/><path class="c" d="M7 14h6"/>',
    livro: '<path d="M12 6v14M12 6L4 4v14l8 2 8-2V4z"/><path class="c" d="M15 9l3-.7M15 12.500l3-.7"/>',
    claude: '<path d="M3 4h18v16H3z"/><path class="c" d="M7 9l3 3-3 3M12 15h5"/>',
    code: '<path d="M8 6l-5 6 5 6M16 6l5 6-5 6"/><path class="c" d="M13.500 5l-3 14"/>',
    r: '<path d="M3 4h18v16H3z"/><path class="c" d="M9 16V8h4a2.200 2.200 0 0 1 0 4.500H9M12.500 12.500L15.500 16"/>',
    rstudio: '<circle cx="12" cy="12" r="9"/><path class="c" d="M9 16V8h4a2.200 2.200 0 0 1 0 4.500H9M12.500 12.500L15.500 16"/>',
    git: '<circle cx="6" cy="5" r="2.300"/><circle cx="6" cy="19" r="2.300"/><path d="M6 7.300v9.400"/><path class="c" d="M18 9.300q0 5.700-6 5.700H6"/><circle class="c" cx="18" cy="7" r="2.300"/>',
    foco: '<ellipse cx="12" cy="18" rx="6" ry="2"/><ellipse cx="12" cy="12.500" rx="9" ry="2.600"/><ellipse class="c" cx="12" cy="7" rx="6" ry="2"/>',
    painel: '<path d="M3 4h18v16H3z"/><path class="c" d="M7 16v-4M12 16V8M17 16v-6"/>',
    fundo: '<path d="M3 4h18v16H3zM3 17l6-6 5 5 3-3 4 4"/><path class="c" d="M16 8h1"/>',
    programa: '<path d="M4 4h7v7H4zM13 13h7v7h-7zM4 13h7v7H4z"/><path class="c" d="M13 4h7v7h-7z"/>',
    busca: '<circle cx="10" cy="10" r="6"/><path class="c" d="M15 15l6 6"/>',
  };
  const icone = (qual) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONES[qual]}</svg>`;

  const Marca = { piramide, pixels, letreiro, origami, icone, ICONES };
  if (typeof module !== 'undefined' && module.exports) module.exports = Marca;
  else raiz.Marca = Marca;
})(typeof window === 'undefined' ? globalThis : window);
