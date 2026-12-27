// Uso do Claude: junção das leituras, projeção e a linha de status.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const req = createRequire(import.meta.url);
const U = req('../app/uso-claude.js');
const V = req('../app/vista.js');
const H = 3_600_000;
const agora = Date.parse('2026-12-25T15:00:00Z');
const lim = (s: number, zs: number, w: number, zw: number) => ({ five_hour: { used_percentage: s, resets_at: zs / 1000 }, seven_day: { used_percentage: w, resets_at: zw / 1000 } });

describe('uso do Claude', () => {
  it('projeta pelo ritmo médio e diz quando enche', () => {
    // 2 das 5 horas, 60% usado: termina em 150%, cheio 3h20 depois do começo.
    const r = U.resumo(U.juntar(null, lim(60, agora + 3 * H, 30, agora + 84 * H), agora), agora);
    expect(r.sessao).toMatchObject({ usado: 60, projecao: 150 });
    expect(r.sessao.cheioEm).toBeCloseTo(agora - 2 * H + (10 / 3) * H, -3);
    expect(r.semana).toMatchObject({ usado: 30, projecao: 60, cheioEm: null });
  });
  it('no começo da janela não projeta, e depois de zerar não mostra número velho', () => {
    const g = U.juntar(null, lim(4, agora + 4.8 * H, 1, agora + 167 * H), agora);
    expect(U.resumo(g, agora).sessao).toMatchObject({ usado: 4, projecao: null });
    expect(U.resumo(g, agora + 5 * H).sessao).toBeNull();
    expect(U.resumo(null, agora)).toEqual({ sessao: null, semana: null });
  });
  it('sessão parada do Claude não traz número velho de volta', () => {
    const g = U.juntar(null, lim(50, agora + 3 * H, 20, agora + 90 * H), agora);
    expect(U.juntar(g, lim(35, agora + 3 * H + 5000, 18, agora + 90 * H), agora + 1000)).toEqual(g);
    expect(U.juntar(g, lim(99, agora - H, 21, agora + 90 * H), agora + 1000)).toMatchObject({ sessao: { usado: 50 }, semana: { usado: 21 } });
    expect(U.juntar(g, lim(2, agora + 8 * H, 21, agora + 90 * H), agora + 1000).sessao.usado).toBe(2);
    expect(U.juntar(g, undefined, agora)).toEqual(g);
  });
  it('texto da barra: usado, projeção e aviso', () => {
    const r = U.resumo(U.juntar(null, lim(60, agora + 3 * H, 30, agora + 84 * H), agora), agora);
    const s = V.usoClaude('sessao', r.sessao, agora, 'America/Sao_Paulo');
    expect(s).toMatchObject({ texto: '60›150%', alerta: true });
    expect(s.dica).toContain('13:20');
    expect(V.usoClaude('semana', r.semana, agora, 'America/Sao_Paulo')).toMatchObject({ texto: '30%', alerta: false });
    expect(V.usoClaude('semana', null, agora, 'America/Sao_Paulo')).toBeNull();
  });
  it('guarda o caminho da janela, sem repetir trecho parado, e recomeça quando ela zera', () => {
    const z = agora + 3 * H;
    const passo = (g: unknown, s: number, min: number, zera = z) => U.juntar(g, lim(s, zera, 20, agora + 90 * H), agora + min * 60_000);
    let g: any = null;
    for (const [s, min] of [[10, 0], [10, 5], [10, 9], [10.2, 12], [30, 20]]) g = passo(g, s!, min!);
    const t = (min: number) => agora + min * 60_000;
    expect(g.sessao.pontos).toEqual([[t(0), 10], [t(12), 10], [t(20), 30]]);
    expect(passo(g, 25, 21).sessao.pontos).toEqual(g.sessao.pontos); // leitura velha
    expect(passo(g, 1, 200, z + 5 * H).sessao.pontos).toEqual([[t(200), 1]]);
    // Arquivo de antes do gráfico, sem o caminho: parte da última leitura.
    const antigo = { sessao: { usado: 8, zera: z, lido: agora } };
    expect(passo(antigo, 12, 5).sessao.pontos).toEqual([[t(0), 8], [t(5), 12]]);
    expect(U.resumo(antigo, agora).sessao).toMatchObject({ comeco: z - 5 * H, pontos: [[agora, 8]] });
  });
  it('o gráfico: projeção até o fim, cortada no alto quando estoura, e ausente cedo demais ou no limite', () => {
    const G = req('../app/marca/grafico.js');
    const c = { x: 0, y: 0, l: 100, a: 116 }; // 1 ponto por %
    const j = (usado: number, projecao: number | null) => ({ usado, projecao, comeco: 0, zera: 100, pontos: [[50, usado]] });
    expect(G.caminhos(j(30, 60), c)).toMatchObject({ uso: 'M0 116L50 86', ritmo: 'M50 86L100 56', limite: 16 });
    expect(G.caminhos(j(80, 160), c).ritmo).toBe('M50 36L72.5 0'); // mesma inclinação
    expect(G.caminhos(j(3, null), c).ritmo).toBeNull();
    expect(G.caminhos(j(100, 200), c).ritmo).toBeNull();
    // As duas janelas no mesmo desenho, cada uma com a sua cor; a que falta não aparece.
    expect(G.miudo(null)).not.toContain('uso');
    const as2 = { sessao: j(80, 160), semana: j(30, 60) };
    for (const svg of [G.miudo(as2), G.grande(as2)]) for (const q of ['sessao', 'semana']) expect(svg).toContain(`class="uso ${q}"`);
    expect(G.grande({ sessao: null, semana: j(30, 60) })).not.toContain('sessao');
  });
  it('a linha de status guarda os limites e mostra a linha de antes', () => {
    const pasta = mkdtempSync(join(tmpdir(), 'tyrell-uso-'));
    const roda = (entrada: string, ...antes: string[]) => spawnSync(process.execPath, [join(__dirname, '../scripts/linha-claude.cjs'), ...antes], { input: entrada, encoding: 'utf8', env: { ...process.env, TYRELL_USO: join(pasta, 'uso-claude.json') } });
    const eco = ['-e', "process.stdin.on('data', (d) => process.stdout.write('antes:' + JSON.parse(d).model))"];
    const z = Date.now() + 3 * H;
    const r = roda(JSON.stringify({ model: 'x', rate_limits: lim(12.4, z, 40, z) }), process.execPath, ...eco);
    expect(r.stdout).toBe('antes:x');
    expect(JSON.parse(readFileSync(join(pasta, 'uso-claude.json'), 'utf8')).sessao.usado).toBe(12.4);
    expect(roda('isto não é json').stdout).toBe('5h – · semana –');
  });
});
