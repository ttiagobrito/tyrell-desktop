// O R do Tyrell: qual instalação, em que pasta um script roda e com que ambiente.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const R = createRequire(import.meta.url)('../app/r.js');
let base: string;
beforeEach(() => void (base = mkdtempSync(join(tmpdir(), 'tyrell-teste-r-'))));
afterEach(() => rmSync(base, { recursive: true, force: true }));
const arquivo = (...p: string[]) => {
  const a = join(base, ...p);
  mkdirSync(join(a, '..'), { recursive: true });
  writeFileSync(a, '');
  return a;
};

describe('onde está o R', () => {
  it('a versão mais nova, por número e não por letra; pasta sem o programa não conta', () => {
    arquivo('R-4.9.1', 'bin', 'x64', 'Rterm.exe');
    const novo = arquivo('R-4.10.0', 'bin', 'x64', 'Rterm.exe');
    mkdirSync(join(base, 'R-5.0.0'));
    expect(R.acharR(null, base)).toBe(novo);
  });
  it('a pasta do config.json vale; errada, ou sem R nenhum, dá null', () => {
    const meu = arquivo('outro lugar', 'bin', 'x64', 'Rterm.exe');
    expect(R.acharR(join(base, 'outro lugar'))).toBe(meu);
    expect(R.acharR(join(base, 'nada'))).toBeNull();
    expect(R.acharR(null, join(base, 'nada'))).toBeNull();
  });
});

describe('pasta em que o script roda', () => {
  it('dentro de R/, a de cima, mesmo com um .Rproj mais acima', () => {
    arquivo('p', 'p.Rproj');
    expect(R.raizDoScript(arquivo('p', 'meu projeto', 'R', '01.R'))).toBe(join(base, 'p', 'meu projeto'));
  });
  it('senão, a do .Rproj mais próximo', () => {
    arquivo('p', 'p.Rproj');
    expect(R.raizDoScript(arquivo('p', 'cod', 'a', '01.R'))).toBe(join(base, 'p'));
  });
  it('senão, a do próprio script', () => {
    expect(R.raizDoScript(arquivo('solto', '01.R'))).toBe(join(base, 'solto'));
  });
});

describe('o que entra no console', () => {
  it('só .R de caminho completo', () => {
    expect(R.ehScript('C:\\a\\b.R')).toBe(true);
    expect(R.ehScript('C:\\a\\b.r')).toBe(true);
    for (const x of ['b.R', 'C:\\a\\b.Rmd', 'C:\\a\\b.R.exe', 'C:\\a\\b.Rproj', null, 3]) expect(R.ehScript(x)).toBe(false);
  });
  it('gráfico só com o nome que o perfil dá', () => {
    expect(R.ehGrafico('0001.png')).toBe(true);
    for (const x of ['..\\0001.png', 'parcial.tmp', '1.png', '0001.png.exe', undefined]) expect(R.ehGrafico(x)).toBe(false);
  });
  it('ambiente: leva o perfil e o script, deixa o que é de outra sessão', () => {
    const a = R.ambiente({ PATH: 'x', R_LIBS_USER: 'y', R_HOME: 'z', RSTUDIO: '1', CLAUDECODE: '1', ELECTRON_RUN_AS_NODE: '1' }, { script: 'C:\\a b\\c.R', graficos: 'C:\\g' });
    expect(a).toMatchObject({ PATH: 'x', R_LIBS_USER: 'y', TYRELL_SCRIPT: 'C:\\a b\\c.R', TYRELL_GRAFICOS: 'C:\\g' });
    expect(a.R_PROFILE).toMatch(/r[\\/]perfil\.R$/);
    for (const k of ['R_HOME', 'RSTUDIO', 'CLAUDECODE', 'ELECTRON_RUN_AS_NODE']) expect(a).not.toHaveProperty(k);
    expect(R.ambiente({}, { graficos: 'g' })).not.toHaveProperty('TYRELL_SCRIPT');
  });
});
