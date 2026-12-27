// O R do Tyrell, sem Electron: onde ele está, em que pasta um script roda e com
// que ambiente o console abre. Não muda nada na instalação do R.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const RAIZ = 'C:\\Program Files\\R';
const existe = (p) => fs.existsSync(p);
const terminalDe = (pasta) => path.join(pasta, 'bin', 'x64', 'Rterm.exe');

/** Caminho do Rterm.exe, ou null. `escolhido`: pasta do R no config.json; sem ela, a versão mais nova. */
function acharR(escolhido = null, raiz = RAIZ) {
  if (escolhido) return existe(terminalDe(escolhido)) ? terminalDe(escolhido) : null;
  let nomes;
  try {
    nomes = fs.readdirSync(raiz);
  } catch {
    return null;
  }
  return (
    nomes
      .filter((n) => /^R-\d+\.\d+\.\d+$/.test(n))
      .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
      .map((n) => terminalDe(path.join(raiz, n)))
      .find(existe) || null
  );
}

const ehScript = (p) => typeof p === 'string' && path.win32.isAbsolute(p) && /\.r$/i.test(p);

/**
 * Pasta em que o script roda. Dentro de uma pasta R, a de cima, porque os scripts
 * dos projetos chamam source("R/..."); senão, a do .Rproj mais próximo; senão, a dele.
 */
function raizDoScript(arquivo) {
  const dele = path.dirname(arquivo);
  if (path.basename(dele).toLowerCase() === 'r') return path.dirname(dele);
  for (let p = dele; ; p = path.dirname(p)) {
    try {
      if (fs.readdirSync(p).some((n) => /\.rproj$/i.test(n))) return p;
    } catch {
      // pasta que não dá para ler: segue subindo
    }
    if (path.dirname(p) === p) return dele;
  }
}

const ARGUMENTOS = ['--no-save', '--no-restore', '--quiet'];

/** Ambiente do console: o caminho do script vai por aqui, nunca dentro de um comando. */
function ambiente(base, { script = null, graficos }) {
  // O R herdaria pastas e perfis de outra sessão dele, como a do RStudio.
  const limpo = Object.fromEntries(Object.entries(base).filter(([k]) => !/^(CLAUDE|WT_|ELECTRON_|NODE_OPTIONS$|RSTUDIO|R_HOME$|R_PROFILE$|R_SESSION_TMPDIR$)/i.test(k)));
  return { ...limpo, COLORTERM: 'truecolor', R_PROFILE: path.join(__dirname, 'r', 'perfil.R'), TYRELL_GRAFICOS: graficos, ...(script && { TYRELL_SCRIPT: script }) };
}

/** Um gráfico gravado pelo perfil.R: 0001.png, 0002.png... */
const ehGrafico = (nome) => typeof nome === 'string' && /^\d{4,}\.png$/.test(nome);

module.exports = { ARGUMENTOS, acharR, ambiente, ehGrafico, ehScript, raizDoScript };
