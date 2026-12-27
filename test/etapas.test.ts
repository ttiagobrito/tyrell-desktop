// Abertura: progresso, tempo mínimo e máximo; e a lista zerada do origami.
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const req = createRequire(import.meta.url);
const { criarEtapas, MINIMO, MAXIMO } = req('../app/etapas.js');
const V = req('../app/vista.js');
const Marca = req('../app/marca/marca.js');
const MODULOS = [['a', 'Agenda', 'buscando'], ['b', 'Barra', 'reservando']];

describe('abertura', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('some no tempo mínimo quando tudo responde, sem contar quem falhou como interligado', () => {
    const fim = vi.fn();
    const e = criarEtapas(MODULOS, { aoFim: fim });
    expect(e.quadro()).toMatchObject({ vistos: 0, total: 2, texto: 'Agenda: buscando' });
    e.pronto('b');
    e.pronto('b', false);
    e.pronto('outro');
    e.pronto('a', false);
    expect(e.quadro()).toMatchObject({ vistos: 2, ligados: 1, texto: 'Sem resposta: Agenda' });
    vi.advanceTimersByTime(MINIMO - 1);
    expect(fim).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fim.mock.calls).toEqual([['pronto']]);
    vi.advanceTimersByTime(MAXIMO);
    expect(fim).toHaveBeenCalledTimes(1);
  });
  it('nunca passa de 4 segundos, e a pessoa fecha antes', () => {
    const fim = vi.fn();
    criarEtapas(MODULOS, { aoFim: fim });
    vi.advanceTimersByTime(4000);
    expect(fim.mock.calls).toEqual([['tempo']]);
    const outro = vi.fn();
    criarEtapas(MODULOS, { aoFim: outro }).fechar();
    expect(outro.mock.calls).toEqual([['pessoa']]);
  });
});

describe('marca', () => {
  it('origami só no dia em que a lista acabou', () => {
    expect(V.diaDoOrigami(1, 0, '2026-12-25', null)).toBe('2026-12-25');
    expect(V.diaDoOrigami(0, 0, '2026-12-25', '2026-12-25')).toBe('2026-12-25');
    expect(V.diaDoOrigami(0, 0, '2026-12-26', '2026-12-25')).toBeNull();
    expect(V.diaDoOrigami(0, 2, '2026-12-25', '2026-12-25')).toBeNull();
  });
  it('a pirâmide da bandeja tem fundo transparente e luz à esquerda', () => {
    const p = Marca.pixels(32);
    const em = (x: number, y: number) => [...p.slice((y * 32 + x) * 4, (y * 32 + x) * 4 + 4)];
    expect(p.length).toBe(32 * 32 * 4);
    expect(em(0, 0)).toEqual([0, 0, 0, 0]);
    expect(em(10, 26)).toEqual([0x45, 0x9d, 0xff, 255]); // BGRA
  });
});
