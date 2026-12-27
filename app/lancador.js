// O lançador, sem Electron: acha arquivos pelo nome, lista os programas do menu
// Iniciar e decide o que aparece, e em que ordem, para o que se digitou.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { simples } = require('./achados.js');
const { pedido } = require('./foco.js');

const PULAR = /^(\..*|\$.*|~\$.*|node_modules|renv|__pycache__|appdata|site-packages)$/i;
const SOBRA = /^(~\$.*|\..*|desktop\.ini|thumbs\.db)$|\.(aux|bbl|bcf|blg|fdb_latexmk|fls|synctex\.gz|run\.xml|crdownload|tmp)$/i;

/**
 * Arquivos dentro das raízes: [{ nome, caminho, onde }]. Ligação de pasta não é
 * seguida, senão o banco de dados apareceria uma vez por projeto.
 */
async function listarArquivos(raizes, { fora = [], maximo = 60_000 } = {}) {
  const r = [];
  const longe = new Set(fora.map((p) => p.toLowerCase()));
  const fila = raizes.map((raiz) => ({ raiz: path.dirname(raiz), pasta: raiz }));
  while (fila.length && r.length < maximo) {
    await Promise.all(
      fila.splice(0, 32).map(async ({ raiz, pasta }) => {
        const entradas = await fs.promises.readdir(pasta, { withFileTypes: true }).catch(() => []);
        const onde = path.relative(raiz, pasta);
        for (const e of entradas) {
          const caminho = path.join(pasta, e.name);
          if (e.isDirectory()) {
            if (!PULAR.test(e.name) && !longe.has(caminho.toLowerCase())) fila.push({ raiz, pasta: caminho });
          } else if (e.isFile() && !SOBRA.test(e.name) && r.length < maximo) r.push({ nome: e.name, caminho, onde });
        }
      }),
    );
  }
  return r;
}

/** Programas do menu Iniciar, os do Windows e os da loja: [{ nome, id }]. */
function listarProgramas() {
  const comando = '[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false); ConvertTo-Json -Compress @(Get-StartApps | Select-Object Name, AppID)';
  return new Promise((ok) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', comando], { windowsHide: true, timeout: 20_000, maxBuffer: 4e6, encoding: 'utf8' }, (erro, saida) => {
      try {
        ok(erro ? [] : JSON.parse(saida).filter((x) => x.Name && x.AppID).map((x) => ({ nome: x.Name, id: x.AppID })));
      } catch {
        ok([]);
      }
    });
  });
}

const palavrasDe = (texto) => simples(texto).split(/\s+/).filter(Boolean);
const LETRA = /[\p{L}\p{N}]/u;

/**
 * Quanto o nome combina com as palavras, ou 0. Todas têm de aparecer; as que só
 * estão em `extra` (a pasta) valem pouco, e ao menos uma tem de estar no nome.
 */
function pontos(nome, palavras, extra = '') {
  const n = simples(nome);
  const x = simples(extra);
  let soma = 0;
  let noNome = 0;
  for (const p of palavras) {
    const i = n.indexOf(p);
    if (i < 0) {
      if (!x.includes(p)) return 0;
      soma += 0.2;
      continue;
    }
    noNome++;
    let comeca = i === 0 ? 3 : 1;
    for (let k = i; k > 0; k = n.indexOf(p, k + 1)) if (!LETRA.test(n[k - 1])) comeca = 2;
    soma += comeca;
  }
  if (!noNome) return 0;
  // Empate: o nome mais curto, que é o mais parecido com o digitado.
  return soma / palavras.length + (n === palavras.join(' ') ? 1 : 0) - Math.min(0.5, n.length / 400);
}

/** Os melhores de uma lista; empate mantém a ordem em que vieram. */
function melhores(lista, palavras, quantos) {
  return lista
    .map((x) => ({ x, p: pontos(x.nome, palavras, x.onde) }))
    .filter((y) => y.p > 0)
    .map((y) => ({ ...y, p: y.p + (y.x.recente ? 0.4 : 0) }))
    .sort((a, b) => b.p - a.p)
    .slice(0, quantos);
}

/** São milhares de arquivos: com o mesmo começo de nome, um painel ou um livro interessa mais. */
const PESO = { Painéis: 0.3, Tyrell: 0.2, Arquivos: -0.9 };
/** As duas últimas pastas: é o fim do caminho que distingue um arquivo do outro. */
const fimDe = (onde) => onde.split(/[\\/]/).slice(-2).join(' › ');

/**
 * O que mostrar, na ordem: [{ grupo, tipo, icone, nome, dica, ...alvo }].
 * `f`: { acoes, paineis, programas, arquivos, livros(texto), agenda, terminal }.
 */
function montar(texto, f) {
  const t = texto.trim().replace(/\s+/g, ' ');
  const palavras = palavrasDe(t);
  if (!palavras.length) {
    return [
      ...f.arquivos.filter((a) => a.recente).slice(0, 5).map((a) => ({ grupo: 'Últimos arquivos', tipo: 'arquivo', icone: 'pasta', nome: a.nome, dica: fimDe(a.onde), caminho: a.caminho })),
      ...f.acoes.map((a) => ({ grupo: 'Tyrell', tipo: 'acao', ...a })),
    ];
  }
  const minutos = pedido(t);
  const livros = f.livros(t);
  const naBiblioteca = new Set(livros.flatMap((l) => l.caminhos.map((c) => c.toLowerCase())));
  const grupos = [
    ['Tyrell', melhores(f.acoes, palavras, 3), (a) => ({ tipo: 'acao', ...a })],
    ['Painéis', melhores(f.paineis, palavras, 4), (p) => ({ tipo: 'painel', icone: 'painel', nome: p.nome, id: p.id })],
    ['Programas', melhores(f.programas, palavras, 4), (p) => ({ tipo: 'programa', icone: 'programa', nome: p.nome, id: p.id })],
    // O arquivo do livro também conta: "hotelling1931.pdf" pode ter outro título.
    ['Biblioteca', livros.map((x) => ({ x, p: Math.max(1, ...[x.nome, ...x.caminhos.map((c) => path.win32.basename(c))].map((n) => pontos(n, palavras))) })).sort((a, b) => b.p - a.p).slice(0, 4), (l) => ({ tipo: 'livro', icone: 'livro', nome: l.nome, dica: l.onde, id: l.id })],
    ['Arquivos', melhores(f.arquivos.filter((a) => !naBiblioteca.has(a.caminho.toLowerCase())), palavras, 5), (a) => ({ tipo: 'arquivo', icone: 'pasta', nome: a.nome, dica: fimDe(a.onde), caminho: a.caminho })],
  ]
    .filter(([, l]) => l.length)
    .sort((a, b) => b[1][0].p + (PESO[b[0]] || 0) - a[1][0].p - (PESO[a[0]] || 0));
  return [
    ...(minutos ? [{ grupo: 'Tyrell', tipo: 'foco', icone: 'foco', nome: `Começar um foco de ${minutos} min`, dica: 'Enter', minutos }] : []),
    ...grupos.flatMap(([grupo, l, vira]) => l.map(({ x }) => ({ grupo, ...vira(x) }))),
    { grupo: 'Com o que você digitou', tipo: 'pdfs', icone: 'livro', nome: `Procurar “${t}” dentro dos PDFs`, dica: 'Ctrl+Enter', texto: t },
    ...(f.agenda ? [{ grupo: 'Com o que você digitou', tipo: 'anotar', icone: 'agenda', nome: `Anotar “${t}” na agenda`, dica: 'Shift+Enter', texto: t }] : []),
    ...(f.terminal ? [{ grupo: 'Com o que você digitou', tipo: 'claude', icone: 'claude', nome: `Perguntar “${t}” ao Claude`, dica: '', texto: t }] : []),
  ];
}

module.exports = { listarArquivos, listarProgramas, montar, pontos };
