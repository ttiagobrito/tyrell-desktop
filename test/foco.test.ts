// Cronômetro de foco: contas com o relógio na mão, retomada do disco e anéis.
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const req = createRequire(import.meta.url);
const F = req('../app/foco.js');
const A = req('../app/marca/aneis.js');
const L = req('../app/lancador.js');
const min = 60_000;

describe('contas do foco', () => {
  it('começa cheio, conta pelo relógio e acaba no zero, não antes', () => {
    const f = F.comecar(25, 1000);
    expect(F.retrato(f, 1000)).toEqual({ minutos: 25, resta: 1500, fracao: 0, parado: false, acabou: false });
    expect(F.retrato(f, 1000 + 10 * min)).toMatchObject({ resta: 900, fracao: 0.4 });
    expect(F.retrato(f, 1000 + 25 * min - 1)).toMatchObject({ resta: 1, acabou: false });
    expect(F.retrato(f, 1000 + 99 * min)).toMatchObject({ resta: 0, fracao: 1, acabou: true });
  });
  it('a pausa não conta tempo', () => {
    const p = F.alternar(F.comecar(25, 0), 5 * min);
    expect(F.retrato(p, 500 * min)).toMatchObject({ resta: 1200, parado: true, acabou: false });
    expect(F.retrato(F.alternar(p, 60 * min), 65 * min)).toMatchObject({ resta: 900, parado: false });
  });
  it('relógio do Windows acertado para trás não aumenta o tempo', () => {
    expect(F.retrato(F.comecar(25, 10 * min), 0).resta).toBe(1500);
  });
  it('recusa tempo sem sentido', () => {
    for (const n of [0, -1, 2.5, 181, NaN, '25', null]) expect(F.comecar(n, 0)).toBeNull();
  });
  it('ao reabrir: continua, segue em pausa, ou some se já acabou ou veio estragado', () => {
    const f = F.comecar(50, 0);
    expect(F.retrato(F.retomar(JSON.parse(JSON.stringify(f)), 20 * min), 20 * min).resta).toBe(1800);
    expect(F.retomar(F.alternar(f, min), 900 * min)).toMatchObject({ corrido: min, desde: null });
    expect(F.retomar(f, 50 * min)).toBeNull();
    for (const x of [null, 3, {}, { total: 'a' }, { ...f, total: 1e12 }, { ...f, corrido: -1 }, { ...f, desde: undefined }]) expect(F.retomar(x, 0)).toBeNull();
  });
  it('lançador: "foco 40" começa; "foco" só mostra a janelinha', () => {
    expect(['foco 40', 'Foco 5 min', 'foco  90 minutos', 'foco', 'foco 0', 'foco 200', 'enfoco 4', 'foco 40 e 5'].map(F.pedido)).toEqual([40, 5, 90, null, null, null, null, null]);
    const f = { acoes: [{ id: 'foco', nome: 'Foco' }], paineis: [], programas: [], arquivos: [], livros: () => [], agenda: false, terminal: false };
    expect(L.montar('foco 40', f)[0]).toMatchObject({ tipo: 'foco', minutos: 40 });
    expect(L.montar('foco', f)[0]).toMatchObject({ tipo: 'acao', id: 'foco' });
  });
});

describe('anéis', () => {
  const conta = (s: string, classe: string) => s.split(`class="${classe}"`).length - 1;
  it('sobem com o tempo, com um só vivo', () => {
    const ver = (f: number, p = false) => ['foi', 'agora', 'agora parado', 'falta', 'trilho'].map((c) => conta(A.desenho(f, p), c));
    expect(ver(0)).toEqual([0, 0, 0, 12, 0]);
    expect(ver(0.5)).toEqual([6, 1, 0, 5, 1]);
    expect(ver(0.5, true)).toEqual([6, 0, 1, 6, 0]);
    expect(ver(1)).toEqual([12, 0, 0, 0, 0]);
    expect(ver(7)).toEqual(ver(1));
    expect(ver(NaN)).toEqual(ver(0));
  });
});
