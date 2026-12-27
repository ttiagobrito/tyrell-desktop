// O que conta como "achei a palavra", igual no índice (SQLite) e no leitor de PDF:
// o destaque na página tem de cair onde a busca achou. Sem DOM: o leitor usa por
// window.Achados; o índice e os testes, pelo require.
(function (raiz) {
  'use strict';

  /** Minúsculo, sem acento, com as ligaduras abertas (ﬁ vira fi). */
  const simples = (s) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  const PALAVRA = /[\p{L}\p{N}]+/gu;
  const palavras = (s) => simples(s).match(PALAVRA) || [];

  /** Com menos letras que isto, a palavra tem de ser igual; com mais, vale o começo (juro acha juros). */
  const MIN_COMECO = 3;

  /**
   * Texto digitado → termos: [{ palavras, comeco }]. Todos têm de estar na página.
   * Entre aspas, a frase exata. Palavra composta (pass-through) vale como frase.
   */
  function termos(digitado) {
    const r = [];
    const partes = String(digitado).slice(0, 300).split(/["“”]/);
    const ultimo = String(digitado).match(/[^\s"“”]+$/)?.[0];
    partes.forEach((parte, i) => {
      if (i % 2) {
        const p = palavras(parte);
        // Aspas ainda abertas: a pessoa está digitando a última palavra.
        if (p.length) r.push({ palavras: p, comeco: i === partes.length - 1 && p.at(-1).length >= MIN_COMECO - 1 });
        return;
      }
      const blocos = parte.split(/\s+/);
      blocos.forEach((bloco, k) => {
        const p = palavras(bloco);
        // "fixed ef", a caminho de "fixed effects": a última palavra ainda está pela metade.
        const pelaMetade = r.length > 0 && i === partes.length - 1 && k === blocos.length - 1 && bloco === ultimo;
        if (p.length) r.push({ palavras: p, comeco: p.at(-1).length >= (pelaMetade ? MIN_COMECO - 1 : MIN_COMECO) });
      });
    });
    return r.slice(0, 12);
  }

  /** Termos → consulta do FTS5. Só entram letras e números, sempre entre aspas: nada do que se digita vira comando. */
  const consulta = (lista) => lista.map((t) => `"${t.palavras.join(' ')}"${t.comeco ? '*' : ''}`).join(' ');

  // ---------- Letras que o PDF guarda trocadas ----------
  //
  // ff, fi, fl, ffi e ffl costumam ser um desenho só. Muitos PDFs guardam esse
  // desenho com o código de outro sinal: "e¤ects", "di§erent", "coe‰cient",
  // "…rst". E LaTeX antigo guarda o acento solto: "necess´ario", "poupan¸ca".

  const VOGAL = '(?<=[aeiouAEIOU])';
  /** Valem em qualquer PDF: dentro de uma palavra, esses sinais não querem dizer outra coisa. */
  const SEMPRE = [
    [new RegExp(`${VOGAL}(?:[¤\u21b5\u001b\u000b]|§(?=\\p{Ll}))`, 'gu'), 'ff'],
    [new RegExp(`${VOGAL}[¢‰\u001e\u000e][ \\n]?(?=\\p{Ll})`, 'gu'), 'ffi'],
    [new RegExp(`${VOGAL}[\u001f\u000f][ \\n]?(?=\\p{Ll})`, 'gu'), 'ffl'],
    [/[\u001c\u000c](?=\p{Ll}{2})/gu, 'fi'],
    [/[\u001d\u000d](?=\p{Ll}{2})/gu, 'fl'],
  ];
  /** Só em PDF que dá o sinal (função sinais): fora dele, "…", "Ö", "á" e "0" são o que parecem. */
  const CONFORME = {
    t: [[/…(?=\p{Ll})/gu, 'fi'], [/‡(?=\p{Ll})/gu, 'fl'], [new RegExp(`${VOGAL}¥(?=\\p{Ll})`, 'gu'), 'ffl']],
    m: [[/Ö(?=\p{Ll})/gu, 'fi'], [/á(?=[aeiouy])/gu, 'fl'], [new RegExp(`${VOGAL}•(?=\\p{Ll})`, 'gu'), 'ffl'], [new RegExp(`${VOGAL}§`, 'gu'), 'ff']],
    b: [[new RegExp(`${VOGAL}0(?=\\p{Ll})`, 'gu'), 'ffi']],
  };
  /** Que trocas este PDF usa, pelo texto dele inteiro: '', 't', 'm' ou 'b'. `minimo`: quantas vezes para ter certeza. */
  function sinais(texto, minimo = 3) {
    const n = (re) => (texto.match(re) || []).length;
    if (n(/[aeiou]¤|\p{Ll}‡\p{Ll}/gu) >= minimo && /\p{Ll}‡\p{Ll}/u.test(texto)) return 't';
    if (n(/[aeiou]§\p{Ll}|[aeiou]¢ ?\p{Ll}|\p{Ll}Ö\p{Ll}/gu) >= minimo && /[aeiou]§\p{Ll}|\p{Ll}Ö\p{Ll}/u.test(texto)) return 'm';
    if (n(/[aeiou]\u21b5/gu) >= minimo) return 'b';
    return '';
  }

  /** Palavra partida no fim da linha: "infla-⏎ção". */
  const PARTIDA = /(?<=[\p{L}¤§¢‰\u21b5])[-\u00ad\u2010]\n(?=[\p{Ll}\u001c\u001d])/gu;
  const ACENTO = { '´': '\u0301', '`': '\u0300', 'ˆ': '\u0302', '˜': '\u0303', '¨': '\u0308', '¸': '\u0327' };
  const SOLTO = /´[aeiouıAEIOU]|`[aA]|ˆ[aeoAEO]|˜[aonAON]|¨[aeiouAEIOU]|¸[cC]/gu;
  /** Cedilha depois do c: "poupanc¸a", "INTRODUC¸ ˜AO". */
  const CEDILHA = /(?<=[cC])¸ ?(?=[´ˆ˜]?\p{L})/gu;

  /** O que muda no texto bruto: [[início, fim, texto novo], …], em ordem e sem sobrepor. */
  function consertos(texto, letras = '') {
    const r = [];
    const por = (re, novo) => {
      for (const m of texto.matchAll(re)) r.push([m.index, m.index + m[0].length, typeof novo === 'string' ? novo : novo(m[0])]);
    };
    por(PARTIDA, '');
    for (const [re, novo] of [...SEMPRE, ...(CONFORME[letras] || [])]) por(re, novo);
    por(SOLTO, (s) => ((s[1] === 'ı' ? 'i' : s[1]) + ACENTO[s[0]]).normalize('NFC'));
    por(CEDILHA, '\u0327');
    r.sort((a, b) => a[0] - b[0]);
    return r.filter((x, i) => !i || x[0] >= r[i - 1][1]);
  }

  /** Texto de uma página para o índice. `letras`: o que sinais() disse do PDF. */
  function limpar(texto, letras) {
    let s = '';
    let p = 0;
    for (const [ini, fim, novo] of consertos(texto, letras)) {
      s += texto.slice(p, ini) + novo;
      p = fim;
    }
    return (s + texto.slice(p))
      .normalize('NFKC')
      .replace(/[\u0000-\u001f\u007f\s]+/g, ' ')
      .trim();
  }

  /** Onde os termos estão em `texto` (o bruto, com \n no fim de cada linha): [[início, fim], …] em ordem. */
  function achar(texto, lista, letras) {
    if (!lista.length) return [];
    let s = '';
    const de = [];
    const entra = (novo, ini, fim) => {
      const x = simples(novo);
      for (let k = 0; k < x.length; k++) de.push([ini, fim]);
      s += x;
    };
    let i = 0;
    const ate = (fim) => {
      for (const c of texto.slice(i, fim)) {
        entra(c, i, i + c.length);
        i += c.length;
      }
    };
    for (const [ini, fim, novo] of consertos(texto, letras)) {
      ate(ini);
      entra(novo, ini, fim);
      i = fim;
    }
    ate(texto.length);
    const todas = [...s.matchAll(PALAVRA)].map((m) => ({ p: m[0], ini: de[m.index][0], fim: de[m.index + m[0].length - 1][1] }));
    const r = [];
    for (const t of lista) {
      const n = t.palavras.length;
      for (let a = 0; a + n <= todas.length; a++) {
        const bate = t.palavras.every((p, k) => (t.comeco && k === n - 1 ? todas[a + k].p.startsWith(p) : todas[a + k].p === p));
        if (bate) r.push([todas[a].ini, todas[a + n - 1].fim]);
      }
    }
    return r.sort((x, y) => x[0] - y[0] || y[1] - x[1]);
  }

  /** A página tem todos os termos? */
  const temTodos = (texto, lista, letras) => lista.length > 0 && lista.every((t) => achar(texto, [t], letras).length > 0);

  const Achados = { achar, consulta, limpar, palavras, simples, sinais, temTodos, termos };
  if (typeof module === 'object' && module.exports) module.exports = Achados;
  else raiz.Achados = Achados;
})(typeof window === 'undefined' ? globalThis : window);
