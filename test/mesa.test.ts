// Modo mesa do widget: contas da barra e do painel, leitura do Banco Central e
// a pasta de atalhos. Tudo sem rede e sem Electron.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const req = createRequire(import.meta.url);
const V = req('../app/vista.js');
const M = req('../app/macro.js');
const P = req('../app/paineis.js');
const TZ = 'America/Sao_Paulo';
const br = (data: string, hora: string) => Date.parse(`${data}T${hora}:00-03:00`);

const macro = {
  dolar: { data: '2026-12-18', valor: 5.6807, serie: [5.9708, 5.543, 5.7256, 5.6807] },
  selic: { data: '2027-01-27', valor: 13.75 },
  ipca12: { data: '2026-11-01', valor: 4.82 },
  desemprego: { data: '2026-10-01', valor: 5.1 },
  focus: { ano: 2027, data: '2026-12-11', ipca: 5.3188, selic: 13, cambio: 5.5022, pib: 0.7 },
};

describe('números do Brasil', () => {
  it('dólar: valor, variação sobre o dia útil anterior e faixa', () => {
    const d = V.dolar(macro, '2026-12-18');
    expect(d).toMatchObject({ valor: '5,68', seta: '▼', variacao: '▼ 0,8% hoje', faixa: '4 dias úteis: 5,54 a 5,97' });
    expect(V.dolar(macro, '2026-12-19').variacao).toBe('▼ 0,8% em 18/12');
  });
  it('dólar parado ou com um dia só não ganha seta de subida nem de queda', () => {
    expect(V.dolar({ dolar: { data: '2026-12-18', valor: 5, serie: [5, 5] } }, '2026-12-18').seta).toBe('=');
    expect(V.dolar({ dolar: { data: '2026-12-18', valor: 5, serie: [5] } }, '2026-12-18').seta).toBe('=');
    expect(V.dolar(null, '2026-12-18')).toBeNull();
  });
  it('caixinhas curtas: hoje em cima, Focus embaixo, desemprego com o mês', () => {
    expect(V.brasilCurto(macro, '2026-12-18').map((x: any) => [x.rotulo, x.valor, x.sub])).toEqual([
      ['Dólar', '5,68', '2027: 5,50'],
      ['Selic', '13,75', '2027: 13,00'],
      ['IPCA', '4,82', '2027: 5,32'],
      ['Desemp.', '5,1', 'out'],
    ]);
  });
  it('o que falta some, sem quebrar o resto', () => {
    expect(V.brasilCurto({ selic: macro.selic }, '2026-12-18')).toEqual([{ rotulo: 'Selic', valor: '13,75', sub: null, dica: 'Meta da Selic, % ao ano' }]);
    expect(V.brasilCurto(null, '2026-12-18')).toEqual([]);
    expect(V.focus({})).toBeNull();
  });
  it('linha do dólar fica dentro da caixa, com o maior em cima', () => {
    const p = V.linha([1, 3, 2], 100, 30);
    expect(p).toEqual([[3, 27], [50, 3], [97, 15]]);
    expect(V.linha([2, 2], 100, 30).every((x: number[]) => x[1] === 15)).toBe(true);
  });
  it('blocos acesos: zero apaga tudo, qualquer uso acende um, 100 acende todos', () => {
    expect([0, 1, 50, 100, 130].map((x) => V.acesos(x, 14))).toEqual([0, 1, 7, 14, 14]);
  });
});

describe('meio da barra do topo', () => {
  const oc = (x: object) => ({ titulo: 'Aula', ocorrencia: '2026-12-18', inicio: br('2026-12-18', '16:00'), fim: br('2026-12-18', '18:00'), deslocamento_min: null, ...x });
  const d = (x: object) => ({ hoje: '2026-12-18', emCurso: null, proximo: null, proximos: [], ...x });
  it('próximo compromisso, com quanto falta', () => {
    expect(V.textoBarra(d({ proximo: oc({}) }), br('2026-12-18', '14:10'), TZ)).toEqual({ texto: 'Aula · hoje 16:00 · em 1 h 50 min', alerta: false });
  });
  it('alerta nos 15 minutos finais e na hora de sair', () => {
    expect(V.textoBarra(d({ proximo: oc({}) }), br('2026-12-18', '15:46'), TZ).alerta).toBe(true);
    const sair = d({ proximo: oc({ deslocamento_min: 25 }) });
    expect(V.textoBarra(sair, br('2026-12-18', '15:00'), TZ)).toEqual({ texto: 'Aula · hoje 16:00 · sair às 15:35', alerta: false });
    expect(V.textoBarra(sair, br('2026-12-18', '15:36'), TZ)).toEqual({ texto: 'Hora de sair: Aula · hoje 16:00', alerta: true });
  });
  it('em curso vem antes; depois de acabar, cai para o próximo item; senão, nada marcado', () => {
    const c = d({ emCurso: oc({}), proximos: [{ titulo: 'Fatura', ocorrencia: '2026-12-21', hora: null }] });
    expect(V.textoBarra(c, br('2026-12-18', '17:30'), TZ).texto).toBe('Agora: Aula · faltam 30 min');
    expect(V.textoBarra(c, br('2026-12-18', '18:01'), TZ).texto).toBe('Fatura · seg 21/12 · 3 dias');
    expect(V.textoBarra(d({}), br('2026-12-18', '18:01'), TZ).texto).toBe('Nada marcado');
  });
});

describe('Banco Central', () => {
  const resposta = (corpo: unknown, ok = true) => ({ ok, status: ok ? 200 : 503, json: async () => corpo });
  const focus = { value: [
    { Indicador: 'IPCA', Data: '2026-12-11', Mediana: 5.31 },
    { Indicador: 'IPCA', Data: '2026-12-10', Mediana: 9 },
    { Indicador: 'Outro', Data: '2026-12-12', Mediana: 1 },
  ] };
  it('lê o SGS e ignora o que não é número', () => {
    expect(M.lerSgs([{ data: '18/12/2026', valor: '5.68' }, { data: '19/12/2026', valor: '-' }])).toEqual([{ data: '2026-12-18', valor: 5.68 }]);
    expect(M.lerSgs({ erro: 'x' })).toEqual([]);
  });
  it('Focus: fica a mediana mais recente de cada indicador', () => {
    expect(M.lerFocus(focus, 2027)).toEqual({ ano: 2027, data: '2026-12-11', ipca: 5.31 });
    expect(M.lerFocus({ value: [] }, 2027)).toBeNull();
    expect([M.anoFocus('2026-06-30'), M.anoFocus('2026-07-01')]).toEqual([2026, 2027]);
  });
  it('nunca pede mais de 20 valores ao SGS, que recusa', async () => {
    const urls: string[] = [];
    await M.buscarMacro(null, '2026-12-18', 1, async (u: string) => (urls.push(u), resposta([])));
    const n = urls.map((u) => /ultimos\/(\d+)/.exec(u)?.[1]).filter(Boolean).map(Number);
    expect(n.length).toBe(4);
    expect(Math.max(...n)).toBeLessThanOrEqual(20);
  });
  it('uma fonte fora do ar não apaga o que já havia', async () => {
    const r = await M.buscarMacro({ ...macro, em: 1 }, '2026-12-18', 2, async (u: string) => {
      if (u.includes('olinda')) return resposta(null, false);
      if (u.includes('sgs.432/')) return resposta([{ data: '18/12/2026', valor: '14.00' }]);
      throw new Error('sem rede');
    });
    expect(r.completo).toBe(false);
    expect(r.macro).toMatchObject({ selic: { valor: 14 }, dolar: macro.dolar, focus: macro.focus, em: 2 });
  });
  it('tudo fora do ar: mantém o antigo com a hora antiga, ou nada', async () => {
    const cai = async () => { throw new Error('sem rede'); };
    expect((await M.buscarMacro({ ...macro, em: 1 }, '2026-12-18', 2, cai)).macro.em).toBe(1);
    expect((await M.buscarMacro(null, '2026-12-18', 2, cai)).macro).toBeNull();
  });
});

describe('pasta de atalhos', () => {
  const pastas: string[] = [];
  afterEach(() => pastas.splice(0).forEach((p) => rmSync(p, { recursive: true, force: true })));
  it('nomes limpos, com acento', () => {
    expect(['painel_mensal.html - Atalho.lnk', 'Relatorio 2027-30.lnk', 'Vendas - relatorio.lnk'].map((n) => P.nomeDe(n, { relatorio: 'relatório' }))).toEqual([
      'Painel mensal', 'Relatório 2027-30', 'Vendas - relatório',
    ]);
    expect(P.nomeDe('constructor.html')).toBe('Constructor');
  });
  it('avisa a página que parou de se atualizar, e só ela', () => {
    const p = mkdtempSync(join(tmpdir(), 'parada-'));
    pastas.push(p);
    mkdirSync(join(p, 'logs'));
    const alvo = join(p, 'relatorio', 'index.html');
    expect(P.paradaDesde(alvo, Date.now())).toBeNull(); // sem marca: não se atualiza sozinha
    writeFileSync(join(p, 'logs', 'ultima_atualizacao_ok.txt'), '2026-11-02 17:28\r\n');
    expect(P.paradaDesde(alvo, Date.parse('2026-12-01T20:00:00'))).toBeNull();
    expect(P.paradaDesde(alvo, Date.parse('2026-12-18T20:00:00'))).toBe('2026-11-02');
  });
  it('lista em ordem, sem atalho quebrado e sem arquivo de outro tipo', () => {
    const p = mkdtempSync(join(tmpdir(), 'atalhos-'));
    pastas.push(p);
    for (const n of ['Vivo.lnk', 'Morto.lnk', 'Ilegivel.lnk', 'a_direto.html', 'notas.txt', 'desktop.ini', 'programa.exe']) writeFileSync(join(p, n), '');
    const alvo = (a: string) => {
      if (a.includes('Ilegivel')) throw new Error('não é atalho');
      return a.includes('Vivo') ? p : join(p, 'sumiu.html');
    };
    expect(P.listar(p, alvo)).toEqual([
      { nome: 'A direto', arquivo: join(p, 'a_direto.html'), alvo: join(p, 'a_direto.html') },
      { nome: 'Vivo', arquivo: join(p, 'Vivo.lnk'), alvo: p },
    ]);
    expect(P.listar(join(p, 'nao-existe'), alvo)).toEqual([]);
    expect(P.listar(null, alvo)).toEqual([]);
  });
});

describe('divisão da tela', () => {
  const L = req('../app/ladrilho.js');
  const area = { x: 320, y: 38, width: 892, height: 716 };
  it('uma ocupa tudo; duas, lado a lado; três, uma e duas; quatro, 2 x 2', () => {
    expect(L.dividir(area, 0)).toEqual([]);
    expect(L.dividir(area, 1)).toEqual([area]);
    expect(L.dividir(area, 2)).toEqual([{ x: 320, y: 38, width: 442, height: 716 }, { x: 770, y: 38, width: 442, height: 716 }]);
    expect(L.dividir(area, 3).map((r: any) => [r.x, r.y, r.height])).toEqual([[320, 38, 716], [770, 38, 354], [770, 400, 354]]);
    expect(L.dividir(area, 4).map((r: any) => [r.x, r.y])).toEqual([[320, 38], [320, 400], [770, 38], [770, 400]]);
  });
  it('de 1 a 9 janelas, em medidas quebradas: nada se sobrepõe nem sai da área', () => {
    for (const a of [area, { x: -7, y: 31, width: 901, height: 703 }]) {
      for (let n = 1; n <= 9; n++) {
        const r = L.dividir(a, n);
        expect(r).toHaveLength(n);
        expect(Math.max(...r.map((c: any) => c.x + c.width))).toBe(a.x + a.width);
        expect(Math.max(...r.map((c: any) => c.y + c.height))).toBe(a.y + a.height);
        for (const c of r) expect([c.x, c.y, c.width, c.height].every(Number.isInteger)).toBe(true);
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
          const [p, q] = [r[i], r[j]];
          expect(p.x + p.width + 8 <= q.x || q.x + q.width + 8 <= p.x || p.y + p.height + 8 <= q.y || q.y + q.height + 8 <= p.y).toBe(true);
        }
      }
    }
  });
});

describe('itens da barra', () => {
  const B = req('../app/itens-barra.js');
  const ligados = (g?: unknown) => B.itens(g).filter((i: any) => i.mostra).map((i: any) => i.id);
  it('dólar, Selic, R, RStudio e Git começam desligados; o resto, ligado', () => {
    expect(ligados()).toEqual(['paineis', 'arquivos', 'livros', 'claude', 'code', 'fundo', 'foco', 'meio', 'cpu', 'mem', 'grafico', 'claude5', 'claude7', 'bat']);
  });
  it('virar liga e desliga, guarda só o que mudou e ignora id ou valor estranho', () => {
    const a = B.virar(undefined, 'dolar');
    expect(a).toEqual({ dolar: true });
    const b = B.virar(a, 'cpu');
    expect(ligados(b)).toEqual(['paineis', 'arquivos', 'livros', 'claude', 'code', 'fundo', 'foco', 'meio', 'mem', 'grafico', 'claude5', 'claude7', 'dolar', 'bat']);
    expect(B.virar(B.virar(b, 'cpu'), 'dolar')).toEqual({ dolar: false, cpu: true });
    expect(B.virar(b, 'nada')).toEqual(b);
    expect(ligados({ cpu: 'nao', selic: 1 })).toEqual(ligados());
  });
});
