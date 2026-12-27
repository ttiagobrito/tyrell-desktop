import { mkdtempSync, mkdirSync, writeFileSync, rmSync, utimesSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const req = createRequire(import.meta.url);
const { tipoDe } = req('../app/tipos.js');
const R = req('../app/recentes.js');
const raiz = mkdtempSync(join(tmpdir(), 'agenda-arq-'));
afterAll(() => rmSync(raiz, { recursive: true, force: true }));

describe('onde cada arquivo abre', () => {
  it('cada tipo no seu lugar, sem ligar para maiúscula', () => {
    const casos: Record<string, string> = {
      'texto_pt.md': 'leitor', 'A.MD': 'leitor', 'painel.html': 'janela', 'artigo.PDF': 'livro', 'fig.png': 'janela',
      'a.R': 'editor', 'main.tex': 'editor', 'b.bib': 'editor', 'dados.csv': 'editor', 'x.do': 'editor', 'LEIAME': 'editor', '.gitignore': 'editor', 'script.js': 'editor', 'a.ps1': 'editor',
      'carta.docx': 'programa', 'planilha.xlsx': 'programa', 'pacote.zip': 'programa', 'base.dta': 'programa', 'a.rds': 'programa',
    };
    for (const [nome, tipo] of Object.entries(casos)) expect([nome, tipoDe(`C:\\a b\\é\\${nome}`)]).toEqual([nome, tipo]);
  });
  it('nada executável é aberto, nem com ponto ou espaço no fim, nem com extensão dupla', () => {
    for (const n of ['a.exe', 'a.BAT', 'a.cmd', 'a.com', 'a.msi', 'a.scr', 'a.vbs', 'a.hta', 'a.reg', 'a.lnk', 'a.url', 'a.jar', 'a.iso', 'a.exe.', 'a.exe ', 'foto.png.exe', '.exe', 'a.md.lnk']) expect([n, tipoDe(`C:\\x\\${n}`)]).toEqual([n, 'nada']);
  });
});

describe('últimos arquivos', () => {
  const tudo = () => true;
  it('junta as fontes sem repetir, fica com a data mais nova e ordena', () => {
    const r = R.juntar([[{ caminho: 'c:\\t\\A.md', quando: 10 }, { caminho: 'C:\\t\\b.R', quando: 30 }], [{ caminho: 'C:/t/a.md', quando: 50 }]], 10, tudo);
    expect(r).toEqual([{ caminho: 'C:\\t\\a.md', quando: 50 }, { caminho: 'C:\\t\\b.R', quando: 30 }]);
  });
  it('tira temporário, atalho, sumido e linha quebrada; respeita o limite', () => {
    const l = ['C:\\Users\\x\\AppData\\Local\\a.txt', 'C:\\t\\~$carta.docx', 'C:\\t\\a.tmp', 'C:\\t\\a.lnk', '', 'relativo.md', 'C:\\t\\sumiu.md', 'C:\\t\\1.md', 'C:\\t\\2.md', 'C:\\t\\3.md'].map((caminho, i) => ({ caminho, quando: 100 - i }));
    l.push({ caminho: 'C:\\t\\sem data.md', quando: NaN });
    expect(R.juntar([l], 2, (p: string) => !p.includes('sumiu')).map((x: any) => x.caminho)).toEqual(['C:\\t\\1.md', 'C:\\t\\2.md']);
  });
  it('lê o histórico do VS Code, com acento, espaço e #, e ignora pasta estragada', () => {
    const h = join(raiz, 'History');
    const alvo = join(raiz, 'nota é # 1.md');
    mkdirSync(join(h, 'a'), { recursive: true });
    mkdirSync(join(h, 'ruim'));
    writeFileSync(join(h, 'a', 'entries.json'), JSON.stringify({ resource: pathToFileURL(alvo).href, entries: [{ timestamp: 5 }, { timestamp: 9 }] }));
    writeFileSync(join(h, 'ruim', 'entries.json'), '{');
    expect(R.doCode(h).filter((x: any) => x.caminho)).toEqual([{ caminho: alvo, quando: 9 }]);
    expect(R.doCode(join(raiz, 'nao existe'))).toEqual([]);
  });
  it('lê os recentes do Windows, do mais novo para o mais velho, e só reabre atalho que mudou', () => {
    const p = join(raiz, 'Recent');
    mkdirSync(p);
    for (const [n, t] of [['velho.lnk', 1000], ['novo.lnk', 2000], ['x.txt', 3000], ['vazio.lnk', 1500]] as const) {
      writeFileSync(join(p, n), '');
      utimesSync(join(p, n), t, t);
    }
    let lidos = 0;
    const alvoDe = (a: string) => {
      lidos++;
      if (a.includes('vazio')) throw new Error('sem alvo');
      return `C:\\t\\${a.split('\\').pop()!.replace('.lnk', '.md')}`;
    };
    expect(R.doWindows(p, alvoDe).map((x: any) => x.caminho)).toEqual(['C:\\t\\novo.md', '', 'C:\\t\\velho.md']);
    R.doWindows(p, alvoDe);
    expect(lidos).toBe(3);
  });
  it('lista uma pasta: pastas primeiro, ordem natural, sem ocultos; erro vira frase', async () => {
    const p = join(raiz, 'pasta');
    mkdirSync(join(p, 'Zeta'), { recursive: true });
    mkdirSync(join(p, '.git'));
    for (const n of ['fig10.png', 'fig2.png', 'área #1.md', 'desktop.ini', '~$carta.docx']) writeFileSync(join(p, n), 'x');
    const r = await R.pasta(p);
    expect(r.itens.map((x: any) => x.nome)).toEqual(['Zeta', 'área #1.md', 'fig2.png', 'fig10.png']);
    expect(r.pai).toBe(raiz);
    expect((await R.pasta(p, 2)).mais).toBe(2);
    expect((await R.pasta(join(p, 'nada'))).erro).toBe('Esta pasta não existe mais.');
    expect((await R.pasta('C:\\System Volume Information')).erro).toBe('O Windows não deixou abrir esta pasta.');
    expect((await R.pasta('C:\\')).pai).toBeNull();
  });
});
