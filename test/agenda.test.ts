// O módulo da agenda contra um servidor de mentira, e a leitura do config.json.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const req = createRequire(import.meta.url);
const { criarAgenda, SemSessao } = req('../app/modulos/agenda.js');
const { lerConfig } = req('../app/config.js');

let servidor: Server | null = null;
afterEach(() => void servidor?.close());

/** Aceita a chave 'certa' e o código 123456; a sessão vale enquanto for a atual. */
async function subir() {
  const s = { pedidos: [] as string[], sessao: 'a1' };
  servidor = createServer((q, r) => {
    let corpo = '';
    q.on('data', (p) => (corpo += p));
    q.on('end', () => {
      s.pedidos.push(`${q.method} ${q.url} ${corpo}`.trim());
      if (q.url === '/api/entrar') {
        const ok = ['certa', '123456'].includes(JSON.parse(corpo).codigo);
        r.writeHead(ok ? 200 : 403, ok ? { 'set-cookie': `sessao=${s.sessao}; HttpOnly` } : {}).end('{}');
      } else if (q.headers.cookie !== `sessao=${s.sessao}`) r.writeHead(401).end('{}');
      else r.writeHead(200, { 'content-type': 'application/json' }).end('{"hoje":"2026-12-25"}');
    });
  });
  await new Promise<void>((ok) => servidor!.listen(0, '127.0.0.1', ok));
  return { ...s, s, url: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}` };
}

describe('módulo agenda', () => {
  it('entra com a chave, guarda a sessão e lê o painel', async () => {
    const { url, s } = await subir();
    const guardadas: string[] = [];
    const a = criarAgenda({ url, chave: 'certa', guardarSessao: async (t: string) => void guardadas.push(t) });
    expect(await a.painel()).toEqual({ hoje: '2026-12-25' });
    expect(guardadas).toEqual(['a1']);
    s.sessao = 'b2'; // a sessão venceu no servidor
    expect(await a.painel()).toEqual({ hoje: '2026-12-25' });
    expect(guardadas).toEqual(['a1', 'b2']);
  });

  it('sem chave, pede para entrar, e o código do bot resolve', async () => {
    const { url } = await subir();
    const avisos: boolean[] = [];
    const a = criarAgenda({ url, depois: (falta: boolean) => void avisos.push(falta) });
    await expect(a.painel()).rejects.toBeInstanceOf(SemSessao);
    expect(await a.acoes.feito('x1', '2026-12-25')).toHaveProperty('erro');
    expect(avisos).toEqual([true]);
    expect(await a.acoes.entrar('999999')).toHaveProperty('erro');
    expect(await a.acoes.entrar(' 123456 ')).toEqual({ ok: true });
    expect((await a.acoes.feito('x1', '2026-12-25')).status).toBe(200);
  });

  it('pedido torto não sai do programa', async () => {
    const { url, s } = await subir();
    const { acoes } = criarAgenda({ url, chave: 'certa' });
    for (const r of [acoes.feito('../x', '2026-12-25'), acoes.feito('x', 'hoje'), acoes.apagar('a b'), acoes.lista('x', 'constructor'), acoes.anotar('  '), acoes.anotar('x'.repeat(501)), await acoes.entrar('12')]) expect(r).toHaveProperty('erro');
    expect(s.pedidos).toEqual([]);
    await acoes.lista('x', 'apagar');
    await acoes.presente('x', '2026-12-25');
    expect(s.pedidos.slice(1)).toEqual(['DELETE /api/lista/x', 'POST /api/itens/x/presente {"ocorrencia":"2026-12-25"}']);
  });

  it('sem endereço fica desligado, e sem rede devolve erro em vez de cair', async () => {
    expect(criarAgenda({ url: null }).ligada).toBe(false);
    const a = criarAgenda({ url: 'http://127.0.0.1:9', chave: 'certa' });
    expect(await a.acoes.anotar('algo amanhã')).toHaveProperty('erro');
  });
});

describe('config.json', () => {
  const pasta = mkdtempSync(join(tmpdir(), 'tyrell-'));
  const ler = (nome: string, texto: string) => {
    writeFileSync(join(pasta, nome), texto);
    return lerConfig(join(pasta, nome));
  };
  it('sem arquivo ou com arquivo quebrado, segue vazio', () => {
    expect(lerConfig(join(pasta, 'nao-existe.json'))).toMatchObject({ agenda: { url: null }, terminal: null, erro: null });
    expect(ler('q.json', '{"agenda": {"chave": "segredo"').erro).not.toContain('segredo');
    expect(ler('n.json', 'null').agenda.url).toBeNull();
  });
  it('limpa o endereço e aceita BOM', () => {
    expect(ler('c.json', '\uFEFF{"agenda":{"url":"https://x.dev//"},"fundos":" C:\\\\f "}')).toMatchObject({ agenda: { url: 'https://x.dev' }, fundos: 'C:\\f' });
  });
});
