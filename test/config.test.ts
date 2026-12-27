// config.json: vazio, estragado e completo.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';

const { lerConfig } = createRequire(import.meta.url)('../app/config.js');
const pasta = mkdtempSync(join(tmpdir(), 'config-'));
afterAll(() => rmSync(pasta, { recursive: true, force: true }));
const ler = (texto: string) => {
  const p = join(pasta, 'c.json');
  writeFileSync(p, texto);
  return lerConfig(p, 'C:\\Users\\x');
};
const vazio = {
  agenda: { url: null, chave: null, bot: null }, atalhos: null, acentos: {}, terminal: null, fundos: null, ajustesFundos: {}, r: null, brasil: false, temaPaineis: null,
  lugares: [], biblioteca: { entram: [], fora: [], minimo: undefined }, foraDoLancador: [], erro: null,
};

it('sem arquivo, vazio ou com tipos trocados: tudo no padrão', () => {
  expect(lerConfig(join(pasta, 'nao-existe.json'))).toEqual(vazio);
  expect(ler('{}')).toEqual(vazio);
  expect(ler('null')).toEqual(vazio);
  expect(ler('{"lugares":"x","biblioteca":[1],"acentos":[],"fundos":3,"brasil":"sim","foraDoLancador":[null,""],"agenda":"x"}')).toEqual(vazio);
});
it('JSON estragado avisa sem mostrar o conteúdo', () => {
  const c = ler('{"agenda":{"chave":"segredo"');
  expect(c).toEqual({ ...vazio, erro: 'O config.json não é um JSON válido.' });
});
it('o modelo é válido, e ~ vira a pasta do usuário', () => {
  const c = ler(readFileSync(join(__dirname, '../config.exemplo.json'), 'utf8'));
  expect(c.erro).toBeNull();
  expect(c.lugares).toEqual([
    { nome: 'Documents', caminho: 'C:\\Users\\x\\Documents' },
    { nome: 'Downloads', caminho: 'C:\\Users\\x\\Downloads' },
    { nome: 'Projeto', caminho: 'C:\\Users\\x\\Documents\\meu-projeto' },
  ]);
  expect(c.biblioteca).toEqual({ entram: ['C:\\Users\\x\\Documents', 'C:\\Users\\x\\Downloads'], fora: ['C:\\Users\\x\\Documents\\privado'], minimo: 5 });
  expect(ler('{"terminal":"~backup\\\\x","fundos":"~"}')).toMatchObject({ terminal: '~backup\\x', fundos: 'C:\\Users\\x' });
});
