import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const req = createRequire(import.meta.url);
const X = req('../app/achados.js');
const B = req('../app/biblioteca.js');
const I = req('../app/biblioteca-indice.js');
const raiz = mkdtempSync(join(tmpdir(), 'agenda-bib-'));
const bancos: any[] = [];
afterAll(() => {
  for (const b of bancos) b.close();
  rmSync(raiz, { recursive: true, force: true });
});
const partes = (t: string, q: string) => X.achar(t, X.termos(q)).map(([a, b]: number[]) => t.slice(a, b));

/** PDF mínimo com uma linha de texto por página. */
function pdf(linhas: string[], titulo = '') {
  const n = linhas.length;
  const obj = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Count ${n} /Kids [${linhas.map((_, i) => `${4 + 2 * i} 0 R`).join(' ')}] >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'];
  linhas.forEach((l, i) => {
    const s = l ? `BT /F1 12 Tf 50 700 Td ${l.split('\n').map((x) => `(${x}) Tj 0 -14 Td`).join(' ')} ET` : '';
    obj.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + 2 * i} 0 R >>`, `<< /Length ${Buffer.byteLength(s, 'latin1')} >>\nstream\n${s}\nendstream`);
  });
  obj.push(`<< /Title (${titulo}) >>`);
  let t = '%PDF-1.4\n';
  const pos = obj.map((o, i) => {
    const p = Buffer.byteLength(t, 'latin1');
    t += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return p;
  });
  const x = Buffer.byteLength(t, 'latin1');
  t += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${pos.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${obj.length + 1} /Root 1 0 R /Info ${obj.length} 0 R >>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(t, 'latin1');
}

describe('o que conta como achado', () => {
  it('ignora acento e maiúscula, e a palavra vale pelo começo', () => {
    expect(partes('A Inflação e os JUROS reais', 'inflacao juro')).toEqual(['Inflação', 'JUROS']);
    expect(partes('europa eu', 'eu')).toEqual(['eu']);
  });
  it('aspas: a frase exata, mesmo partida entre linhas', () => {
    expect(partes('modelo de efeitos\nfixos e efeitos muito fixos', '"efeitos fixos"')).toEqual(['efeitos\nfixos']);
    expect(partes('efeitos fixados', '"efeitos fixo"')).toEqual([]);
    expect(partes('efeitos fixados', '"efeitos fix')).toEqual(['efeitos fixados']);
  });
  it('palavra partida no fim da linha e ligadura continuam sendo a palavra', () => {
    expect(partes('a infla-\nção caiu', 'inflação')).toEqual(['infla-\nção']);
    expect(X.limpar('a infla-\nção  caiu\u0000 de\tﬁm')).toBe('a inflação caiu de fim');
    expect(partes('os coeﬁcientes', 'coeficiente')).toEqual(['coeﬁcientes']);
  });
  it('letras que o PDF guarda trocadas: acha e marca, em cada família de PDF', () => {
    // Wooldridge (¤, ‰), sempre; os outros, só com o sinal do próprio PDF.
    expect(X.limpar('…xed e¤ects, coe‰cient, coe¢ cients, payo¤ is')).toBe('...xed effects, coefficient, coefficients, payoff is');
    expect(partes('the …xed e¤ects model', 'effects')).toEqual(['e¤ects']);
    expect(partes('coe¢ cient', 'coefficient')).toEqual(['coe¢ cient']);
    expect(X.limpar('\u001crmas identi\u001cca\u00e7\u00e3o e\u001bect')).toBe('firmas identificação effect');
    const tci = 'e¤ect di¤erent in‡ation e¤ort ‡exible …xed speci…c';
    expect(X.sinais(tci)).toBe('t');
    expect(X.limpar(tci, 't')).toBe('effect different inflation effort flexible fixed specific');
    expect(X.achar('the …xed e¤ects', X.termos('"fixed effects"'), 't')).toEqual([[4, 15]]);
    const mac = 'e§ect di§erent speciÖc Örst reáect';
    expect(X.sinais(mac)).toBe('m');
    expect(X.limpar(mac, X.sinais(mac))).toBe('effect different specific first reflect');
    const boe = 'e\u21b5ects di\u21b5erent o\u21b5 coe0cient';
    expect(X.limpar(boe, X.sinais(boe))).toBe('effects different off coefficient');
  });
  it('texto normal com esses sinais fica como está', () => {
    for (const t of ['Österreich e o Pará…mas não', 'o art. 5º § 1º e a § 2', 'custa 5¢ cada, ou ¤ 3', 'Ricardo Reis‡ e coautores', 'água, máquina, 2005 e a0', 'Yt´Yg - 1']) {
      expect(X.sinais(t)).toBe('');
      expect(X.limpar(t)).toBe(t.normalize('NFKC').replace(/\s+/g, ' '));
    }
  });
  it('acento solto de LaTeX antigo', () => {
    expect(X.limpar('necess´ario poupan¸ca gest˜ao econˆomico n´ıvel G¨urkaynak INTRODUC¸ ˜AO')).toBe('necessário poupança gestão econômico nível Gürkaynak INTRODUÇÃO');
    expect(partes('a poupan¸ca cai', 'poupança')).toEqual(['poupan¸ca']);
  });
  it('a última palavra pela metade não esvazia a busca', () => {
    expect(X.consulta(X.termos('fixed ef'))).toBe('"fixed"* "ef"*');
    expect(X.consulta(X.termos('"fixed ef'))).toBe('"fixed ef"*');
    expect(X.consulta(X.termos('fixed ef '))).toBe('"fixed"* "ef"');
    expect(X.consulta(X.termos('teste t'))).toBe('"teste"* "t"');
    expect(X.consulta(X.termos('eu'))).toBe('"eu"');
  });
  it('nada do que se digita vira comando da busca', () => {
    for (const q of ['a" OR "b', 'x* AND NOT y', 'NEAR(a b)', '^titulo:', "'; drop table livros; --", '"""', '()*-+', 'pass-through']) {
      const c = X.consulta(X.termos(q));
      expect(c === '' || /^("[\p{L}\p{N} ]+"\*?)( "[\p{L}\p{N} ]+"\*?)*$/u.test(c)).toBe(true);
    }
    expect(X.consulta(X.termos('pass-through "Preço Real" eu'))).toBe('"pass through"* "preco real" "eu"*');
  });
});

describe('trecho mostrado na busca', () => {
  const junto = (t: string, q: string) => B.trecho(t, X.termos(q)).map((p: any) => (p.m ? `[${p.t}]` : p.t)).join('');
  it('escolhe o pedaço com mais termos juntos e corta em espaço', () => {
    const t = `${'palavra solta juros aqui e ali '.repeat(20)}a inflação reage aos juros${' com o passar do tempo'.repeat(20)}`;
    const r = junto(t, 'inflacao juros');
    expect(r).toContain('[inflação] reage aos [juros]');
    expect(r.length).toBeLessThan(260);
    expect(r).toMatch(/^… ?\S/);
    for (const p of r.replace(/[…[\]]/g, ' ').trim().split(/\s+/)) expect(t.split(' ')).toContain(p);
  });
  it('texto curto sai inteiro, e sem achado sai o começo', () => {
    expect(junto('só juros', 'juro')).toBe('só [juros]');
    expect(junto('nada aqui', 'juro')).toBe('nada aqui');
    expect(junto('', 'juro')).toBe('');
  });
});

describe('nomes e pastas', () => {
  it('usa o título do PDF só quando parece título', () => {
    expect(B.titulo('Public Debt and Low Interest Rates', 'C:\\x\\blanchard2019.pdf')).toBe('Public Debt and Low Interest Rates');
    for (const ruim of ['', 'D2705', 'Microsoft Word - 04 Hallak Namir', 'INVENTARIO_FORTALEZA.indd', 'INTENSIVO II', 'Slide 1', 'untitled']) expect(B.titulo(ruim, 'C:\\x\\hallak_neto_2012.pdf')).toBe('hallak neto 2012');
    expect(B.nomeLimpo('C:\\x\\Children Moving (z-library.sk, 1lib.sk, z-lib.sk).pdf')).toBe('Children Moving');
  });
  it('a pasta de fora vence, e nome parecido não engana', () => {
    const cfg = { entram: ['C:\\d\\livros', 'C:\\d\\artigos'], fora: ['C:\\d\\artigos\\nov'] };
    expect(B.raizDe('c:\\D\\Livros\\a\\b.pdf', cfg)).toBe('C:\\d\\livros');
    expect(B.raizDe('C:\\d\\artigos\\nov\\x.pdf', cfg)).toBe(null);
    expect(B.raizDe('C:\\d\\artigos\\novos\\x.pdf', cfg)).toBe('C:\\d\\artigos');
    expect(B.raizDe('C:\\d\\livros2\\x.pdf', cfg)).toBe(null);
  });
  it('as pastas do config.json: ~ é a do usuário, e o que falta tem padrão', () => {
    const c = B.lerPastas({ entram: ['~\\Documents\\livros\\'], fora: ['D:/x'] }, 'C:\\Users\\x');
    expect([c.entram, c.fora, c.minimo, c.pular.has('node_modules')]).toEqual([['C:\\Users\\x\\Documents\\livros'], ['D:\\x'], 5, true]);
  });
});

describe('índice de ponta a ponta', () => {
  const cfg = { entram: [join(raiz, 'a'), join(raiz, 'b')], fora: [join(raiz, 'a', 'fora')], pular: new Set(['node_modules']), minimo: 2 };
  const nomes = (db: any) => B.lista(db).map((l: any) => l.titulo).sort();
  it('lê, acha na página certa, acompanha mudança e não toca nos PDFs', async () => {
    for (const p of ['a/fora', 'a/node_modules', 'b']) mkdirSync(join(raiz, p), { recursive: true });
    const juros = pdf(['Capa do livro sobre moeda e bancos centrais no Brasil', 'A infla\xe7\xe3o responde aos juros com defasagem longa', 'Os efeitos\nfixos absorvem o que n\xe3o muda no tempo, infla-\n\xe7\xe3o'], 'Moeda e juros no Brasil');
    writeFileSync(join(raiz, 'a', 'juros.pdf'), juros);
    writeFileSync(join(raiz, 'b', 'copia de juros.pdf'), juros);
    writeFileSync(join(raiz, 'b', 'trade é # 1.pdf'), pdf(['The terms of trade and the exchange rate, again and again', 'Inflation targeting and the pass-through to consumer prices']));
    writeFileSync(join(raiz, 'a', 'imagem.pdf'), pdf(['', '', '']));
    writeFileSync(join(raiz, 'a', 'curto.pdf'), pdf(['uma pagina so com texto suficiente para ser lida sem problema']));
    writeFileSync(join(raiz, 'a', 'vazio.pdf'), '');
    writeFileSync(join(raiz, 'a', 'estragado.pdf'), 'isto não é um PDF');
    writeFileSync(join(raiz, 'a', 'fora', 'x.pdf'), juros);
    writeFileSync(join(raiz, 'a', 'node_modules', 'y.pdf'), juros);
    const antes = [statSync(join(raiz, 'a', 'juros.pdf')).mtimeMs, readFileSync(join(raiz, 'a', 'juros.pdf')).length];
    const db = B.abrirBanco(join(raiz, 'banco', 'b.sqlite'));
    bancos.push(db);
    expect((await I.varrer({ db, cfg })).novos).toBe(7);
    expect([statSync(join(raiz, 'a', 'juros.pdf')).mtimeMs, readFileSync(join(raiz, 'a', 'juros.pdf')).length]).toEqual(antes);
    const l = B.lista(db);
    expect(Object.fromEntries(l.map((x: any) => [x.titulo, x.situacao]))).toEqual({ 'Moeda e juros no Brasil': 'pronto', 'trade é # 1': 'pronto', imagem: 'digitalizado', vazio: 'erro', estragado: 'erro' });
    expect(l.find((x: any) => x.paginas === 3 && x.situacao === 'pronto').outros.length).toBe(1);
    const r = B.buscar(db, 'INFLACAO');
    expect(r.livros.map((x: any) => x.paginas.map((p: any) => p.pagina))).toEqual([[2, 3]]);
    expect(r.livros[0].paginas[0].trecho.find((p: any) => p.m).t).toBe('inflação');
    expect(B.buscar(db, '"efeitos fixos"').livros[0].paginas[0].pagina).toBe(3);
    expect(B.buscar(db, 'pass-through').livros[0].paginas[0].pagina).toBe(2);
    expect(B.buscar(db, 'inflacao trade').total).toBe(0);
    for (const q of ['', '"', '***', 'OR']) expect(B.buscar(db, q).total).toBe(0);
    const id = r.livros[0].id;
    expect(B.livroDe(db, join(raiz, 'b', 'copia de juros.pdf'))).toBe(id);
    expect(B.paginasCom(db, id, 'juro')).toEqual([2]);
    expect(B.buscar(db, 'inflation OR', { ids: [id] }).total).toBe(0);
    expect(B.porTitulo(l, 'moeda brasil').length).toBe(1);

    expect((await I.varrer({ db, cfg })).novos).toBe(0); // nada mudou: não lê de novo
    writeFileSync(join(raiz, 'a', 'juros.pdf'), pdf(['Outra capa, com outro assunto bem diferente do primeiro', 'Aqui se fala de desemprego e de sal\xe1rios no setor formal'], 'Desemprego e renda'));
    utimesSync(join(raiz, 'a', 'juros.pdf'), 2_000_000_000, 2_000_000_000);
    rmSync(join(raiz, 'b', 'trade é # 1.pdf'));
    expect(B.livroDe(db, join(raiz, 'a', 'juros.pdf'))).toBe(null); // mudou: o índice não vale para ele
    await I.varrer({ db, cfg });
    expect(nomes(db)).toEqual(['Desemprego e renda', 'Moeda e juros no Brasil', 'estragado', 'imagem', 'vazio'].sort());
    expect(B.buscar(db, 'trade').total).toBe(0);
    rmSync(join(raiz, 'b'), { recursive: true });
    await I.varrer({ db, cfg });
    expect(nomes(db)).toContain('Moeda e juros no Brasil'); // pasta de origem fora do ar: nada se perde
  }, 30_000);
});
