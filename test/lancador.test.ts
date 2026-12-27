// Lançador: o que aparece para cada busca, em que ordem, e a leitura das pastas.
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const req = createRequire(import.meta.url);
const L = req('../app/lancador.js');
const V = req('../app/vista.js');

const arq = (nome: string, onde = 'Pesquisa', recente = false) => ({ nome, onde, caminho: `C:\\${onde}\\${nome}`, recente });
const fontes = (mais = {}) => ({
  acoes: [{ id: 'livros', icone: 'livro', nome: 'Biblioteca' }, { id: 'claude', icone: 'claude', nome: 'Claude' }],
  paineis: [{ nome: 'Painel macro Brasil', id: 0 }],
  programas: [{ nome: 'Calculadora', id: 'calc!App' }, { nome: 'RStudio', id: 'rstudio' }],
  arquivos: [arq('notas_hotelling.md'), arq('recalculo.R', 'paper'), arq('main.tex', 'meu_artigo'), arq('hotel1931.pdf', 'artigos')],
  livros: (t: string) => (/hotel/i.test(t) ? [{ id: 7, nome: 'Hotelling (1931)', onde: 'artigos', caminhos: ['C:\\artigos\\HOTEL1931.pdf'] }] : []),
  agenda: true,
  terminal: true,
  ...mais,
});
const ver = (t: string, f = fontes()) => L.montar(t, f).map((x: any) => `${x.tipo}: ${x.nome}`);

describe('lançador', () => {
  it('o melhor grupo vem primeiro: começo do nome ganha do meio da palavra', () => {
    expect(ver('calc').slice(0, 2)).toEqual(['programa: Calculadora', 'arquivo: recalculo.R']);
    expect(ver('bibl')[0]).toBe('acao: Biblioteca');
    expect(ver('macro')[0]).toBe('painel: Painel macro Brasil');
    expect(ver('CÁLC')[0]).toBe('programa: Calculadora'); // sem acento, sem caixa
  });
  it('com o mesmo começo de nome, painel e livro vêm antes de arquivo solto', () => {
    const f = fontes({ arquivos: [arq('painel.rds'), arq('hotelling1931.txt')], livros: (t: string) => (/hotel/i.test(t) ? [{ id: 7, nome: 'The Economics of Exhaustible Resources', onde: 'artigos', caminhos: ['C:\\a\\hotelling1931.pdf'] }] : []) });
    expect(ver('painel', f).slice(0, 2)).toEqual(['painel: Painel macro Brasil', 'arquivo: painel.rds']);
    expect(ver('hotel', f)[0]).toBe('livro: The Economics of Exhaustible Resources');
  });
  it('da pasta, mostra o fim do caminho', () => {
    expect(L.montar('main', fontes({ arquivos: [arq('main.tex', 'docs\\paper\\meu artigo\\R')] }))[0].dica).toBe('meu artigo › R');
  });
  it('livro da biblioteca não se repete como arquivo', () => {
    expect(ver('hotel').slice(0, 2)).toEqual(['livro: Hotelling (1931)', 'arquivo: notas_hotelling.md']);
    expect(ver('hotel')).not.toContain('arquivo: hotel1931.pdf');
  });
  it('a pasta ajuda, mas não basta; todas as palavras têm de aparecer', () => {
    expect(ver('main artigo')[0]).toBe('arquivo: main.tex');
    expect(ver('meu_artigo')[0]).toMatch(/^pdfs/);
    expect(ver('main cobb')[0]).toMatch(/^pdfs/);
  });
  it('arquivo usado há pouco passa na frente de outro igual', () => {
    const f = fontes({ arquivos: [arq('main.tex', 'a'), arq('main.tex', 'b', true)] });
    expect(L.montar('main', f)[0].caminho).toBe('C:\\b\\main.tex');
  });
  it('o texto digitado sempre pode ir para os PDFs, a agenda e o Claude, se estão ligados', () => {
    expect(ver('  comprar   café ')).toEqual(['pdfs: Procurar “comprar café” dentro dos PDFs', 'anotar: Anotar “comprar café” na agenda', 'claude: Perguntar “comprar café” ao Claude']);
    expect(ver('xyz', fontes({ agenda: false, terminal: false }))).toHaveLength(1);
  });
  it('sem texto: os últimos arquivos e as ações', () => {
    expect(ver('', fontes({ arquivos: [arq('a.md', 'x', true), arq('b.md')] }))).toEqual(['arquivo: a.md', 'acao: Biblioteca', 'acao: Claude']);
  });
  it('lê as pastas sem seguir ligações, sobras do LaTeX nem pastas de programa', async () => {
    const casa = mkdtempSync(join(tmpdir(), 'tyrell-lanc-'));
    const r = join(casa, 'docs');
    for (const p of ['paper/node_modules', 'paper/.git', 'Programas']) mkdirSync(join(r, p), { recursive: true });
    for (const p of ['paper/main.tex', 'paper/main.aux', 'paper/~$x.docx', 'paper/node_modules/a.js', 'paper/.git/b', 'Programas/c.txt']) writeFileSync(join(r, p), '');
    symlinkSync(join(r, 'paper'), join(r, 'ligacao'), 'junction');
    expect(await L.listarArquivos([r, join(casa, 'nao-existe')], { fora: [join(r, 'Programas')] })).toEqual([{ nome: 'main.tex', caminho: join(r, 'paper', 'main.tex'), onde: join('docs', 'paper') }]);
  });
  it('a resposta da agenda vira aviso, com o que dá para desfazer', () => {
    expect(V.anotado({ status: 201, dados: { lista: [{ id: 'a', texto: 'Café' }], repetidos: [] } })).toMatchObject({ ok: true, texto: '📝 Na lista: Café', lista: [{ id: 'a' }] });
    expect(V.anotado({ status: 201, dados: { lista: [], repetidos: ['Café'] } }).texto).toBe('Já estava na lista: Café');
    expect(V.anotado({ status: 201, dados: { id: 'x', titulo: 'Consulta', data: '2026-12-27', hora: '15:00' } })).toMatchObject({ ok: true, presente: false, texto: '📌 Consulta · dom 27/12 15:00' });
    expect(V.anotado({ status: 422 }).ok).toBe(false);
    expect(V.anotado({ erro: 'sem rede' }).texto).toBe('Não deu para anotar: sem rede');
    expect(V.anotado(undefined).ok).toBe(false);
  });
});
