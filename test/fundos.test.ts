import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const F = createRequire(import.meta.url)('../app/fundos.js');
const raiz = mkdtempSync(join(tmpdir(), 'agenda-fundos-'));
afterAll(() => rmSync(raiz, { recursive: true, force: true }));
const tela = { w: 1920, h: 1200, painel: 491 };

/** Imagem w×h em que cada pixel vale fn(x, y), em cinza. */
const img = (w: number, h: number, fn: (x: number, y: number) => number) => {
  const px = Buffer.alloc(w * h * 4, 255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.fill(fn(x, y), (y * w + x) * 4, (y * w + x) * 4 + 3);
  return { px, w, h };
};
const cinza = (px: Buffer, w: number, x: number, y: number) => px[(y * w + x) * 4] ?? -1;

describe('adaptar imagem à tela', () => {
  it('deitada cobre a tela toda; em pé entra inteira, no meio do que sobra ao lado do painel', () => {
    const d = F.encaixe({ w: 1097, h: 561, lisa: false }, tela);
    expect([d.modo, d.h, d.w >= 1920]).toEqual(['cobrir', 1200, true]);
    const p = F.encaixe({ w: 640, h: 1138, lisa: false }, tela);
    expect([p.modo, p.w, p.h, p.y0]).toEqual(['espelho', 675, 1200, 0]);
    expect(Math.abs(p.x0 + p.w / 2 - (491 + 1920) / 2)).toBeLessThanOrEqual(1);
    expect(F.encaixe({ w: 640, h: 1138, lisa: true }, tela).modo).toBe('cor');
    expect(F.encaixe({ w: 640, h: 1138, lisa: true }, tela, { x: 'painel' }).x0).toBe(491);
  });
  it('gira no sentido horário e dá a volta completa', () => {
    const a = img(3, 2, (x, y) => 10 * y + x);
    const g = F.girar(a, 90);
    expect([g.w, g.h, cinza(g.px, 2, 1, 0), cinza(g.px, 2, 0, 0)]).toEqual([2, 3, 0, 10]);
    expect(F.girar(F.girar(a, 90), 270).px.equals(a.px)).toBe(true);
    expect(F.girar(F.girar(a, 180), 180).px.equals(a.px)).toBe(true);
  });
  it('no espelho, a emenda não dá salto', () => {
    const r = F.completar(img(16, 4, (x) => x * 10), 64, 20, 'espelho');
    for (let x = 1; x < 64; x++) expect(Math.abs(cinza(r, 64, x, 0) - cinza(r, 64, x - 1, 0))).toBeLessThanOrEqual(10);
    expect(cinza(r, 64, 20, 0)).toBe(0);
  });
  it('na cor, um objeto encostado na beirada não puxa a cor do lado', () => {
    const r = F.completar(img(64, 20, (x, y) => (y < 6 ? 250 : x < 32 ? 20 : 40)), 200, 60, 'cor');
    expect([cinza(r, 200, 0, 0), cinza(r, 200, 199, 0), cinza(r, 200, 92, 2)]).toEqual([20, 40, 250]);
  });
});

describe('lista de fundos', () => {
  it('ordem natural, só imagem, e pasta que não existe dá lista vazia', () => {
    for (const n of ['10.jpg', '2.JPG', '1.png', 'nota.txt', 'é # 3.jpeg']) writeFileSync(join(raiz, n), n);
    const l = F.listar(raiz, tela);
    expect(l.map((f: any) => f.nome)).toEqual(['1.png', '2.JPG', '10.jpg', 'é # 3.jpeg']);
    expect(F.listar(raiz, { ...tela, w: 1366 })[0].chave).not.toBe(l[0].chave);
    expect(F.listar(join(raiz, 'nada'), tela)).toEqual([]);
  });
  it('o próximo dá a volta; se o atual sumiu, começa do primeiro', () => {
    const l = [{ nome: 'a' }, { nome: 'b' }];
    expect(['a', 'b', 'sumiu', null].map((n) => F.proxima(l, n).nome)).toEqual(['b', 'a', 'a', 'a']);
  });
  it('adapta uma vez só, pula a que não serve e continua com as prontas se a pasta sumir', async () => {
    const prontos = join(raiz, 'prontos');
    let lidas = 0;
    const falsa = (w: number, h: number): any => ({
      isEmpty: () => !w, getSize: () => ({ width: w, height: h }), toBitmap: () => Buffer.alloc(w * h * 4, 9), toPNG: () => Buffer.from('p'), toJPEG: () => Buffer.from('j'),
      resize: (t: any) => falsa(t.width, t.height || 1), crop: (t: any) => falsa(t.width, t.height),
    });
    const nativeImage = { createFromPath: (a: string) => (lidas++, a.endsWith('10.jpg') ? falsa(300, 200) : falsa(450, 800)), createFromBitmap: (_b: Buffer, t: any) => falsa(t.width, t.height) };
    const pedir = (pasta: string) => F.atualizar({ pasta, prontos, tela: { w: 192, h: 120, painel: 49 }, nativeImage, pausa: 0 });
    const r = await pedir(raiz);
    expect(r.map((f: any) => f.nome)).toEqual(['1.png', '2.JPG', 'é # 3.jpeg']);
    expect(lidas).toBe(4);
    await pedir(raiz);
    expect(lidas).toBe(4);
    expect(await pedir(join(raiz, 'nada'))).toEqual(r);
    expect(F.guardadas(prontos)).toEqual(r);
  });
});
