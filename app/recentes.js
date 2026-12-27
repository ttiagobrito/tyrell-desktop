// Últimos arquivos usados, juntando três fontes que já existem: os recentes do
// Windows, o histórico do que foi salvo no VS Code e o que se abriu pela agenda.
// Só lê; nada é vigiado nem enviado.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { fileURLToPath } = require('node:url');

/** Fora da lista: temporários, dados de programas e atalhos. */
const IGNORA = [/\\appdata\\/i, /\\temp\\/i, /\\node_modules\\/i, /\\\.git\\/i, /\\\$recycle\.bin\\/i, /\\~\$[^\\]*$/, /\.(tmp|lnk|url|crdownload|part)$/i];
const chave = (p) => p.toLowerCase();
const arrumar = (p) => path.win32.normalize(p).replace(/^[a-z]:/, (l) => l.toUpperCase());

const ehArquivo = (p) => {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
};

/** Junta listas de { caminho, quando }, sem repetir, do mais novo para o mais velho. */
function juntar(fontes, limite = 60, existe = ehArquivo) {
  const m = new Map();
  for (const { caminho, quando } of fontes.flat()) {
    if (!caminho || !Number.isFinite(quando)) continue;
    const p = arrumar(caminho);
    if (!/^([A-Z]:\\|\\\\)/.test(p) || IGNORA.some((r) => r.test(p))) continue;
    const ja = m.get(chave(p));
    if (!ja || ja.quando < quando) m.set(chave(p), { caminho: p, quando });
  }
  const r = [];
  for (const x of [...m.values()].sort((a, b) => b.quando - a.quando)) {
    if (r.length >= limite) break;
    if (existe(x.caminho)) r.push(x);
  }
  return r;
}

const atalhos = new Map();
/** Pasta Recent do Windows. Cada atalho só é aberto de novo se mudou. */
function doWindows(pasta, alvoDe, quantos = 120) {
  let nomes;
  try {
    nomes = fs.readdirSync(pasta).filter((n) => /\.lnk$/i.test(n));
  } catch {
    return [];
  }
  const datados = [];
  for (const n of nomes) {
    try {
      datados.push({ n, quando: fs.statSync(path.join(pasta, n)).mtimeMs });
    } catch {
      // sumiu entre a lista e a leitura
    }
  }
  datados.sort((a, b) => b.quando - a.quando);
  return datados.slice(0, quantos).map(({ n, quando }) => {
    const ja = atalhos.get(n);
    if (ja && ja.quando === quando) return ja;
    let caminho = '';
    try {
      caminho = alvoDe(path.join(pasta, n));
    } catch {
      // atalho sem arquivo (página, configuração)
    }
    const x = { caminho, quando };
    atalhos.set(n, x);
    return x;
  });
}

/** Histórico local do VS Code: uma pasta por arquivo salvo, com a hora de cada versão. */
function doCode(pasta) {
  let dirs;
  try {
    dirs = fs.readdirSync(pasta);
  } catch {
    return [];
  }
  return dirs.map((d) => {
    try {
      const j = JSON.parse(fs.readFileSync(path.join(pasta, d, 'entries.json'), 'utf8'));
      return { caminho: fileURLToPath(j.resource), quando: Math.max(...j.entries.map((e) => e.timestamp)) };
    } catch {
      return { caminho: '', quando: NaN };
    }
  });
}

/** Conteúdo de uma pasta: pastas primeiro, em ordem alfabética. Ocultos e sobras do sistema ficam fora. */
async function pasta(caminho, maximo = 3000) {
  const onde = path.resolve(caminho);
  const pai = path.dirname(onde);
  const base = { caminho: onde, pai: pai === onde ? null : pai };
  let entradas;
  try {
    entradas = await fs.promises.readdir(onde, { withFileTypes: true });
  } catch (e) {
    return { ...base, itens: [], mais: 0, erro: e.code === 'ENOENT' ? 'Esta pasta não existe mais.' : 'O Windows não deixou abrir esta pasta.' };
  }
  const vale = entradas.filter((e) => !/^(\.|~\$|\$)/.test(e.name) && !/^(desktop\.ini|thumbs\.db|ntuser.*|system volume information)$/i.test(e.name));
  const itens = [];
  await Promise.all(
    vale.slice(0, maximo).map(async (e) => {
      const p = path.join(onde, e.name);
      try {
        const s = await fs.promises.stat(p); // segue o atalho de pasta
        itens.push({ nome: e.name, caminho: p, pasta: s.isDirectory(), tamanho: s.isDirectory() ? null : s.size, quando: s.mtimeMs });
      } catch {
        // sem permissão, ou ligação quebrada
      }
    }),
  );
  itens.sort((a, b) => b.pasta - a.pasta || a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }));
  return { ...base, itens, mais: Math.max(0, vale.length - maximo), erro: null };
}

module.exports = { juntar, doWindows, doCode, pasta };
