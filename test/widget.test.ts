// Contas do painel do widget (widget/vista.js, script comum carregado pelo require).
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const V = createRequire(import.meta.url)('../app/vista.js');
const TZ = 'America/Sao_Paulo';
const br = (data: string, hora: string) => Date.parse(`${data}T${hora}:00-03:00`);
const AGORA = br('2026-12-08', '10:00');

describe('widget: textos', () => {
  it('duração arredonda para cima e muda de unidade', () => {
    expect(V.duracao(30_000)).toBe('1 min');
    expect(V.duracao(59 * 60_000)).toBe('59 min');
    expect(V.duracao(80 * 60_000)).toBe('1 h 20 min');
    expect(V.duracao(3 * 3_600_000)).toBe('3 h');
    expect(V.duracao(2 * 86_400_000)).toBe('2 dias');
  });

  it('próximo compromisso: hoje ou dia da semana, com hora de sair', () => {
    const oc = { titulo: 'Consulta', ocorrencia: '2026-12-08', inicio: br('2026-12-08', '11:20'), deslocamento_min: 30 };
    expect(V.proximo(oc, AGORA, TZ)).toEqual({ titulo: 'Consulta', quando: 'hoje 11:20', falta: 'em 1 h 20 min', sair: '10:50', sairJa: false });
    expect(V.proximo(oc, br('2026-12-08', '10:55'), TZ).sairJa).toBe(true);
    const amanha = { titulo: 'Banca', ocorrencia: '2026-12-09', inicio: br('2026-12-09', '15:00'), deslocamento_min: null };
    const p = V.proximo(amanha, AGORA, TZ);
    expect(p.quando).toBe('qua 09/12 15:00');
    expect(p.sair).toBeNull();
  });

  it('em curso mostra o fim e quanto falta', () => {
    const oc = { titulo: 'Aula', fim: br('2026-12-08', '10:25') };
    expect(V.emCurso(oc, AGORA, TZ)).toEqual({ titulo: 'Aula', ate: 'até 10:25', falta: 'faltam 25 min' });
  });

  it('prazo: atrasada, ontem, hoje, amanhã, adiante', () => {
    expect(V.prazo('2026-12-08', '2026-12-05')).toEqual({ curto: 'há 3 dias', texto: 'atrasada há 3 dias (sáb 05/12)', urgente: true, atrasada: true });
    expect(V.prazo('2026-12-08', '2026-12-07').curto).toBe('ontem');
    expect(V.prazo('2026-12-08', '2026-12-08').curto).toBe('hoje');
    expect(V.prazo('2026-12-08', '2026-12-09').curto).toBe('amanhã');
    expect(V.prazo('2026-12-08', '2027-01-06')).toEqual({ curto: '29 dias', texto: 'prazo qua 06/01 · faltam 29 dias', urgente: false, atrasada: false });
  });

  it('resumo do dia recolhido', async () => {
    const { readFileSync } = await import('node:fs');
    const d = JSON.parse(readFileSync(new URL('./fixtures/painel-ensaio.json', import.meta.url), 'utf8'));
    // Orientação já passou; Aula, Remédio e a secretaria estão pendentes. O
    // prazo mais perto é a fatura do cartão (mensal, dia 10).
    expect(V.resumoDia(d, d.agora)).toBe('3 pendentes · 1 atrasada · prazo em 2 dias');
    const vazio = { hoje: '2026-12-08', compromissosHoje: [], atividadesHoje: [{ feito: true }], atrasadas: [], proximos: [] };
    expect(V.resumoDia(vazio, AGORA)).toBe('nada pendente');
  });

  it('variação da semana', () => {
    expect(V.variacao(3)).toEqual({ seta: '↑', texto: '3 na semana', sinal: 1 });
    expect(V.variacao(-5).seta).toBe('↓');
    expect(V.variacao(0).texto).toBe('estável na semana');
  });
});

describe('widget: barra do dia e termômetro', () => {
  it('barra de 7h a 23h com marcas a cada 3 h e o agora', () => {
    const b = V.barra([{ titulo: 'Reunião', de: 690, ate: 750, tipo: 'compromisso', feito: false }], 600);
    expect([b.de, b.ate]).toEqual([420, 1380]);
    expect(b.marcas.map((m: { h: number }) => m.h)).toEqual([9, 12, 15, 18, 21]);
    expect(b.blocos[0].x).toBeCloseTo(28.125);
    expect(b.blocos[0].w).toBeCloseTo(6.25);
    expect(b.agora).toBeCloseTo(18.75);
  });

  it('a barra alarga para caber bloco cedo ou tarde; agora fora some', () => {
    const b = V.barra([{ titulo: 'Voo', de: 5 * 60 + 30, ate: 6 * 60 + 30, tipo: 'compromisso', feito: false }], 23 * 60 + 30);
    expect(b.de).toBe(300);
    expect(b.agora).toBeNull();
  });

  it('ponteiro: 0 à esquerda, 50 em cima, 100 à direita', () => {
    expect(V.angulo(0)).toBe(180);
    expect(V.angulo(50)).toBe(90);
    expect(V.angulo(100)).toBe(0);
    expect(V.angulo(130)).toBe(0);
    expect(V.ponto(100, 100, 80, 90)).toEqual([100, 20]);
    expect(V.arco(100, 100, 80, 0, 100)).toBe('M 20 100 A 80 80 0 0 1 180 100');
  });

  it('as faixas do termômetro batem com as da agenda', () => {
    // Mesma regra de faixaDe em agenda/src/nucleo/jogo.ts: abaixo de 40, abaixo de 70, o resto.
    const faixaDe = (score: number) => (score < 40 ? 'vermelho' : score < 70 ? 'amarelo' : 'verde');
    for (const f of V.FAIXAS) {
      expect(faixaDe(f.de)).toBe(f.faixa);
      expect(faixaDe(f.ate - 1)).toBe(f.faixa);
    }
  });
});

describe('widget: feriado', () => {
  const f = [
    { data: '2026-12-25', nome: 'Natal', onde: 'nacional' },
    { data: '2027-01-01', nome: 'Confraternização Universal', onde: 'nacional' },
  ];
  it('no dia, antes (até 7 dias) e longe', () => {
    expect(V.linhaFeriado(f, '2026-12-25')).toEqual({ hoje: true, texto: '🎉 Feriado: Natal' });
    expect(V.linhaFeriado(f, '2026-12-18')).toEqual({ hoje: false, texto: 'Próximo feriado: sex 25/12 · Natal' });
    expect(V.linhaFeriado(f, '2026-12-17')).toBeNull();
    expect(V.linhaFeriado(f, '2026-12-26')).toEqual({ hoje: false, texto: 'Próximo feriado: sex 01/01 · Confraternização Universal' });
    expect(V.linhaFeriado([{ data: '2027-02-08', nome: 'Carnaval', facultativo: true }], '2027-02-08').texto).toBe('🎉 Feriado: Carnaval (ponto facultativo)');
    expect(V.linhaFeriado(undefined, '2026-12-25')).toBeNull();
  });
});

describe('widget: calendário', () => {
  const oc = (p: object) => ({ id: 'x', titulo: 'X', tipo: 'compromisso', cat: 'compromisso', hora: null, fim: null, feito: false, ...p });
  const HOJE = '2026-12-18';
  const ms = br(HOJE, '10:00');
  const cal = (itens: object[]) => V.calendario({ de: '2026-12-08', ate: '2027-01-02', itens }, HOJE, [{ data: '2026-12-25', nome: 'Natal' }, { data: '2027-01-01', nome: 'Ano-Novo' }], ms);
  const dia = (semanas: any[], data: string) => semanas.flat().find((c: any) => c.data === data);

  it('semanas de segunda a domingo, com os dias de fora em branco e a virada do ano', () => {
    const s = cal([]);
    expect(s).toHaveLength(4);
    expect(s.every((l: any[]) => l.length === 7)).toBe(true);
    expect(s[0].map((c: any) => (c.fora ? '-' : c.dia))).toEqual(['-', 8, 9, 10, 11, 12, 13]);
    expect(s[3].map((c: any) => (c.fora ? '-' : c.dia))).toEqual([28, 29, 30, 31, 1, 2, '-']);
    expect(s.flat().filter((c: any) => !c.fora)).toHaveLength(26);
    expect(s.flat().filter((c: any) => c.mes).map((c: any) => c.data + c.mes)).toEqual(['2026-12-08dez', '2027-01-01jan']);
    expect(dia(s, HOJE)).toMatchObject({ hoje: true, passou: false });
    expect(dia(s, '2026-12-17')).toMatchObject({ hoje: false, passou: true });
    expect(dia(s, '2026-12-25')).toMatchObject({ feriado: 'Natal', dica: 'sex 25/12 · Natal' });
  });

  it('marcas: até 3, o que já passou fica apagado e a tarefa vencida não', () => {
    const s = cal([
      oc({ ocorrencia: '2026-12-16', hora: '16:45', titulo: 'Consulta' }),
      oc({ ocorrencia: '2026-12-16', tipo: 'atividade', cat: 'tarefa', titulo: 'Esquecida' }),
      oc({ ocorrencia: HOJE, hora: '08:00', fim: br(HOJE, '09:00') }),
      oc({ ocorrencia: HOJE, hora: '15:00', fim: br(HOJE, '16:00') }),
      oc({ ocorrencia: HOJE, tipo: 'atividade', cat: 'repete', feito: true, titulo: 'Fatura' }),
      ...[1, 2, 3, 4, 5].map((n) => oc({ ocorrencia: '2026-12-22', titulo: `T${n}` })),
    ]);
    expect(dia(s, '2026-12-16').marcas).toEqual([{ cat: 'tarefa', apagada: false }, { cat: 'compromisso', apagada: true }]);
    expect(dia(s, '2026-12-16').dica).toBe('qua 16/12\n16:45 Consulta\nEsquecida');
    expect(dia(s, HOJE).marcas).toEqual([{ cat: 'compromisso', apagada: false }, { cat: 'compromisso', apagada: true }, { cat: 'repete', apagada: true }]);
    expect(dia(s, '2026-12-22')).toMatchObject({ mais: 3 });
    expect(dia(s, '2026-12-22').marcas).toHaveLength(2);
  });

  it('as categorias do widget são as do núcleo, e o painel de ensaio tem as quatro', async () => {
    const { readFileSync } = await import('node:fs');
    const d = JSON.parse(readFileSync(new URL('./fixtures/painel-ensaio.json', import.meta.url), 'utf8'));
    expect([...new Set(d.calendario.itens.map((o: any) => o.cat))].sort()).toEqual(V.TIPOS.map((t: any) => t.cat).sort());
    expect(d.lista).toHaveLength(5);
  });
});
