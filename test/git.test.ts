// O Git do Tyrell: num repositório de verdade, criado na pasta temporária.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const G = createRequire(import.meta.url)('../app/git.js');
const programa = G.acharGit();
let base: string;
let pasta: string;
let repo: any;
const git = (...a: string[]) => execFileSync(programa, a, { cwd: pasta, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const grava = (nome: string, texto: string) => writeFileSync(join(pasta, nome), texto);
const nomes = async (grupo: string) => (await repo.estado()).itens.filter((x: any) => x.grupo === grupo).map((x: any) => `${x.letra} ${x.caminho}`);

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'tyrell-teste-git-'));
  pasta = join(base, 'meu repo ação');
  mkdirSync(pasta);
  git('init', '-q', '-b', 'main');
  for (const [k, v] of [['user.name', 'Ensaio'], ['user.email', 'ensaio@example.com'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false']]) git('config', k!, v!);
  repo = G.abrirRepo(programa, pasta);
});
afterEach(() => rmSync(base, { recursive: true, force: true, maxRetries: 5 }));

describe('achar', () => {
  it('só pasta com .git, em ordem', () => {
    mkdirSync(join(base, 'solta'));
    mkdirSync(join(base, 'a', '.git'), { recursive: true });
    expect(G.acharRepos(base).map((r: any) => r.nome)).toEqual(['a', 'meu repo ação']);
    expect(G.acharRepos(join(base, 'nada'))).toEqual([]);
  });
  it('sem git na máquina, null', () => expect(G.acharGit('relativo;', join(base, 'nada.exe'))).toBeNull());
});

describe('do arquivo novo ao commit', () => {
  it('marcar, desmarcar e gravar, com acento, espaço e nome que parece padrão', async () => {
    expect(await repo.historico()).toEqual([]);
    grava('inflação nova.txt', 'um\n');
    grava('outro.txt', 'x\n');
    expect((await repo.estado()).vazio).toBe(true);
    const itens = (await repo.estado()).itens;
    const alvo = itens.find((x: any) => x.caminho.startsWith('infl'));
    expect((await repo.marcar([alvo])).ok).toBe(true);
    expect(await nomes('marcado')).toEqual(['A inflação nova.txt']);
    expect((await repo.desmarcar([alvo])).ok).toBe(true); // ainda sem nenhum commit
    expect(await nomes('marcado')).toEqual([]);
    await repo.marcar([alvo]);
    expect((await repo.gravar('Título com ação\n\n# linha que fica')).ok).toBe(true);
    const [c] = await repo.historico();
    expect(c).toMatchObject({ titulo: 'Título com ação', autor: 'Ensaio', pais: [], refs: ['HEAD -> main'] });
    expect(await repo.commit(c.id)).toContain('# linha que fica');
    expect(await repo.commit('HEAD; rm')).toBe('');
  });
  it('marca só o que se pediu, mesmo com * e [ no nome', async () => {
    grava('[ab].txt', '1');
    grava('a.txt', '2');
    await repo.marcar([{ caminho: '[ab].txt' }]);
    expect(await nomes('marcado')).toEqual(['A [ab].txt']);
  });
  it('mudado depois de marcado aparece nos dois grupos, cada um com a sua diferença', async () => {
    grava('a.txt', 'um\n');
    git('add', '.');
    git('commit', '-qm', 'a');
    grava('a.txt', 'dois\n');
    git('add', '.');
    grava('a.txt', 'três\n');
    const { itens } = await repo.estado();
    expect(itens.map((x: any) => x.grupo)).toEqual(['marcado', 'mudou']);
    expect(await repo.diferenca(itens[0])).toMatch(/-um\n\+dois/);
    expect(await repo.diferenca(itens[1])).toMatch(/-dois\n\+três/);
  });
  it('renomeado sai do commit pelos dois nomes; apagado também se marca', async () => {
    grava('velho.txt', 'linha\n'.repeat(20));
    git('add', '.');
    git('commit', '-qm', 'a');
    renameSync(join(pasta, 'velho.txt'), join(pasta, 'novo.txt'));
    await repo.marcar((await repo.estado()).itens);
    const { itens } = await repo.estado();
    expect(itens).toEqual([{ caminho: 'novo.txt', antigo: 'velho.txt', letra: 'R', grupo: 'marcado' }]);
    await repo.desmarcar(itens);
    expect((await nomes('mudou')).sort()).toEqual(['? novo.txt', 'D velho.txt']);
    expect(readFileSync(join(pasta, 'novo.txt'), 'utf8')).toContain('linha');
  });
  it('arquivo e pasta fora do Git também mostram o que têm', async () => {
    grava('novo.txt', 'conteúdo\n');
    mkdirSync(join(pasta, 'dir'));
    grava('dir/x.txt', '1');
    const { itens } = await repo.estado();
    expect(await repo.diferenca(itens.find((x: any) => x.caminho === 'novo.txt'))).toContain('+conteúdo');
    expect(await repo.diferenca(itens.find((x: any) => x.caminho === 'dir/'))).toContain('dir/x.txt');
  });
  it('gancho que recusa: não há commit, e o motivo volta', async () => {
    writeFileSync(join(pasta, '.git', 'hooks', 'pre-commit'), '#!/bin/sh\necho "nota 60, abaixo de 80" >&2\nexit 1\n', { mode: 0o755 });
    grava('a.txt', '1');
    git('add', '.');
    const r = await repo.gravar('x');
    expect(r.ok).toBe(false);
    expect(r.erro).toContain('abaixo de 80');
    expect(await repo.historico()).toEqual([]);
  });
});

describe('enviar', () => {
  it('cria o ramo no origin, conta o que falta, e nunca força', async () => {
    execFileSync(programa, ['init', '-q', '--bare', '-b', 'main', join(base, 'fora.git')]);
    git('remote', 'add', 'origin', join(base, 'fora.git'));
    grava('a.txt', '1');
    git('add', '.');
    git('commit', '-qm', 'um');
    expect(await repo.estado()).toMatchObject({ ramo: 'main', remoto: null });
    expect((await repo.enviar()).ok).toBe(true);
    git('commit', '-q', '--allow-empty', '-m', 'dois');
    expect(await repo.estado()).toMatchObject({ remoto: 'origin/main', frente: 1, atras: 0 });
    expect((await repo.enviar()).ok).toBe(true);
    expect((await repo.estado()).frente).toBe(0);
    git('commit', '-q', '--amend', '--allow-empty', '-m', 'outro dois');
    expect((await repo.enviar()).ok).toBe(false);
    expect(execFileSync(programa, ['--git-dir', join(base, 'fora.git'), 'log', '-1', '--format=%s', 'main'], { encoding: 'utf8' }).trim()).toBe('dois');
  });
});

describe('os rastros do histórico', () => {
  const c = (id: string, ...pais: string[]) => ({ id, pais });
  it('em linha reta, uma faixa só', () => {
    expect(G.trilhas([c('b', 'a'), c('a')])).toEqual([{ col: 0, passa: [], entra: [], sai: [0] }, { col: 0, passa: [], entra: [0], sai: [] }]);
  });
  it('ramo e junção: abre a segunda faixa e fecha no pai comum', () => {
    const t = G.trilhas([c('m', 'x', 'y'), c('y', 'a'), c('x', 'a'), c('a')]);
    expect(t.map((l: any) => l.col)).toEqual([0, 1, 0, 0]);
    expect(t[0].sai).toEqual([0, 1]);
    expect(t[1].passa).toEqual([0]);
    expect(t[3].entra).toEqual([0, 1]);
  });
  it('faixa livre é reaproveitada, e toda linha continua a de cima', () => {
    const t = G.trilhas([c('p', 'a'), c('q', 'a'), c('a', 'z'), c('r', 'z'), c('z')]);
    expect(t.map((l: any) => l.col)).toEqual([0, 1, 0, 1, 0]);
    for (let i = 1; i < t.length; i++) expect([...t[i].passa, ...t[i].entra].sort()).toEqual([...new Set([...t[i - 1].passa, ...t[i - 1].sai])].sort());
  });
});
