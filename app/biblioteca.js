// Biblioteca: quais PDFs entram, com que nome aparecem, e o banco de busca
// (SQLite com FTS5, uma linha por página). Quem escreve no banco é o
// biblioteca-indice.js, num processo à parte; a janela Livros só consulta.
// O banco pode ser apagado: ele se refaz a partir dos PDFs.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { achar, consulta, simples, termos } = require('./achados.js');

/** Muda quando o jeito de ler muda: o banco antigo é refeito. */
const VERSAO = 2;
/** Daqui para cima é livro; abaixo, artigo, capítulo ou apostila. */
const PAGINAS_LIVRO = 150;
/** rowid da página = livro × FOLGA + página: dá para procurar dentro de um livro só. */
const FOLGA = 100_000;

// ---------- Pastas ----------

const PULAR = ['node_modules', '.git', '.Rproj.user', 'renv', '__pycache__', 'AppData', '$RECYCLE.BIN'];

/** { entram, fora, pular, minimo }, ou um .json com isso (nos testes). ~ é a pasta do usuário. */
function lerPastas(fonte, casa) {
  const c = typeof fonte === 'string' ? JSON.parse(fs.readFileSync(fonte, 'utf8')) : fonte;
  const abrir = (l) => (l || []).map((p) => path.win32.normalize(p.replace(/^~/, casa)).replace(/\\+$/, ''));
  return { entram: abrir(c.entram), fora: abrir(c.fora), pular: new Set((c.pular || PULAR).map((n) => n.toLowerCase())), minimo: c.minimo || 5 };
}

const dentroDe = (p, pasta) => p.toLowerCase() === pasta.toLowerCase() || p.toLowerCase().startsWith(`${pasta.toLowerCase()}\\`);

/** A pasta (da lista) a que o arquivo pertence, ou null se ele fica de fora. */
function raizDe(caminho, cfg) {
  if (cfg.fora.some((f) => dentroDe(caminho, f))) return null;
  return cfg.entram.find((e) => dentroDe(caminho, e)) || null;
}

/** Todos os PDFs das pastas. Não segue atalho de pasta, para não ler o mesmo arquivo duas vezes nem sair do lugar. */
async function listarPdfs(cfg) {
  const r = [];
  const pilha = [...cfg.entram];
  for (let n = 0; pilha.length; n++) {
    const pasta = pilha.pop();
    let itens;
    try {
      itens = await fs.promises.readdir(pasta, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const i of itens) {
      const p = path.win32.join(pasta, i.name);
      if (i.isDirectory()) {
        if (!cfg.pular.has(i.name.toLowerCase()) && !cfg.fora.some((f) => dentroDe(p, f))) pilha.push(p);
      } else if (i.isFile() && /\.pdf$/i.test(i.name)) r.push(p);
    }
  }
  return r;
}

// ---------- Nomes ----------

const SEM_VALOR = /^(microsoft (word|powerpoint)|untitled|sem t[ií]tulo|slide|document\d*$|doc\d*$|title$|layout \d|intensivo)|\.(docx?|pptx?|indd|pdf|tex|dvi|qxd|ps|eps|rtf|xlsx?)\b|[\u0000-\u001f\ufffd]/i;

/** Nome do arquivo em forma de gente: sem extensão, marcas de site nem sublinhado. */
const nomeLimpo = (arquivo) =>
  path.win32
    .basename(arquivo)
    .replace(/\.pdf$/i, '')
    .replace(/[([][^()[\]]*(z-?lib|1lib|libgen)[^()[\]]*[)\]]/gi, '')
    .replace(/[_ ]?z-?lib\.org_?/gi, '')
    .replace(/_+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.-]+|[\s.-]+$/g, '') || path.win32.basename(arquivo);

/** Título gravado no PDF, quando parece título de verdade; senão, o nome do arquivo. */
function titulo(doPdf, arquivo) {
  const t = String(doPdf || '').replace(/\s+/g, ' ').trim();
  const serve = t.length >= 8 && t.length <= 300 && /\p{L}{3}.*\s.*\p{L}{2}/u.test(t) && !SEM_VALOR.test(t);
  return serve ? t : nomeLimpo(arquivo);
}

const tipo = (paginas) => (paginas >= PAGINAS_LIVRO ? 'livro' : 'artigo');

// ---------- Banco ----------

function abrirBanco(arquivo) {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  const db = new DatabaseSync(arquivo, { timeout: 4000 });
  db.exec('pragma journal_mode = wal; pragma synchronous = normal;');
  if (db.prepare('pragma user_version').get().user_version !== VERSAO) {
    db.exec(`
      begin immediate;
      drop table if exists livros; drop table if exists arquivos; drop table if exists paginas;
      create table livros (id integer primary key, hash text unique not null, titulo text not null, paginas integer not null,
        situacao text not null, lidas integer not null default 0, quando integer not null, letras text not null default '');
      create table arquivos (caminho text primary key collate nocase, tamanho integer not null, data integer not null, livro integer, nuvem integer not null default 0);
      create index arquivos_livro on arquivos (livro);
      create virtual table paginas using fts5 (texto, tokenize = "unicode61 remove_diacritics 2");
      pragma user_version = ${VERSAO};
      commit;`);
  }
  return db;
}

/**
 * Tudo o que aparece na lista: [{ id, titulo, paginas, tipo, situacao, lidas, caminho, outros }].
 * situacao: 'pronto', 'digitalizado' (sem texto ainda), 'nuvem', 'senha' ou 'erro'.
 */
function lista(db) {
  const r = new Map();
  for (const l of db.prepare("select l.*, a.caminho from livros l join arquivos a on a.livro = l.id where l.situacao <> 'curto' order by length(a.caminho)").all()) {
    const ja = r.get(l.id);
    if (ja) ja.outros.push(l.caminho);
    else r.set(l.id, { id: l.id, titulo: l.titulo, paginas: l.paginas, tipo: tipo(l.paginas), situacao: l.situacao, lidas: l.lidas, caminho: l.caminho, outros: [] });
  }
  const nuvem = db.prepare('select rowid n, caminho from arquivos where livro is null and nuvem = 1').all();
  return [...r.values(), ...nuvem.map((a) => ({ id: -a.n, titulo: nomeLimpo(a.caminho), paginas: 0, tipo: 'livro', situacao: 'nuvem', lidas: 0, caminho: a.caminho, outros: [] }))];
}

/** Com mais páginas que isto, a palavra é comum demais para valer a conta de relevância, que é cara. */
const COMUM = 4000;

const TRECHO = 170;
/**
 * O pedaço da página que mostra mais termos juntos, com as palavras marcadas:
 * [{ t, m }], m = é a palavra procurada. (O snippet() do SQLite faz o mesmo, mas
 * leva 20 vezes mais tempo quando a palavra se repete muito.)
 */
function trecho(texto, lista) {
  const onde = achar(texto, lista);
  if (!onde.length) return [{ t: texto.slice(0, TRECHO), m: false }];
  let melhor = 0;
  let nota = -1;
  for (let a = 0, b = 0; a < onde.length; a++) {
    while (b < onde.length && onde[b][1] - onde[a][0] <= TRECHO) b++;
    // Termos diferentes valem mais do que o mesmo termo repetido.
    const n = new Set(onde.slice(a, b).map(([x, y]) => simples(texto.slice(x, y)))).size * 100 + b - a;
    if (n > nota) [nota, melhor] = [n, a];
  }
  const fimDoBloco = onde.filter(([x, y]) => x >= onde[melhor][0] && y - onde[melhor][0] <= TRECHO).at(-1)?.[1] ?? onde[melhor][1];
  const sobra = Math.max(50, TRECHO - (fimDoBloco - onde[melhor][0]));
  let ini = Math.max(0, onde[melhor][0] - Math.round(sobra * 0.4));
  let fim = Math.min(texto.length, fimDoBloco + Math.round(sobra * 0.6));
  // Corta em espaço, não no meio da palavra.
  if (ini) ini = Math.min(onde[melhor][0], texto.indexOf(' ', ini) + 1);
  if (fim < texto.length) fim = Math.max(fimDoBloco, texto.lastIndexOf(' ', fim));
  const r = [];
  let p = ini;
  for (const [x, y] of onde) {
    if (x < p || y > fim) continue;
    if (x > p) r.push({ t: texto.slice(p, x), m: false });
    r.push({ t: texto.slice(x, y), m: true });
    p = y;
  }
  if (p < fim) r.push({ t: texto.slice(p, fim), m: false });
  if (ini) r.unshift({ t: '…', m: false });
  if (fim < texto.length) r.push({ t: '…', m: false });
  return r;
}

/** Trechos das páginas pedidas (números de linha do banco), por linha. */
function trechos(db, lista, linhas) {
  const s = db.prepare('select texto from paginas where rowid = ?');
  return new Map(linhas.map((r) => [r, trecho(s.get(r)?.texto || '', lista)]));
}

/**
 * Procura em todos os livros (ou só nos `ids`). Cada livro vem com as melhores páginas.
 * { total, livros: [{ id, n, paginas: [{ pagina, trecho }] }] }
 */
function buscar(db, digitado, { ids = null, livros = 40, porLivro = 3 } = {}) {
  const lista = termos(digitado);
  const q = consulta(lista);
  if (!q) return { total: 0, livros: [], maisLivros: 0 };
  const so = ids && new Set(ids);
  const por = new Map();
  let total = 0;
  const achadas = db.prepare('select rowid r, 0 k from paginas where paginas match ?').all(q);
  const comum = achadas.length > COMUM;
  for (const { r, k } of comum ? achadas : db.prepare('select rowid r, rank k from paginas where paginas match ?').all(q)) {
    const id = Math.floor(r / FOLGA);
    if (so && !so.has(id)) continue;
    total++;
    let l = por.get(id);
    if (!l) por.set(id, (l = { id, n: 0, melhores: [] }));
    l.n++;
    // rank do FTS5: quanto menor, melhor. Guarda só as primeiras.
    const m = l.melhores;
    if (m.length < porLivro || k < m.at(-1).k) {
      m.push({ r, k });
      m.sort((a, b) => a.k - b.k);
      if (m.length > porLivro) m.pop();
    }
  }
  // Palavra comum: primeiro os livros em que ela aparece em mais páginas.
  const media = (l) => (comum ? -l.n : l.melhores.reduce((s, x) => s + x.k, 0) / porLivro);
  const primeiros = [...por.values()].sort((a, b) => media(a) - media(b)).slice(0, livros);
  const t = trechos(db, lista, primeiros.flatMap((l) => l.melhores.map((x) => x.r)));
  return {
    total,
    livros: primeiros.map(({ id, n, melhores }) => ({ id, n, paginas: melhores.map(({ r }) => ({ pagina: r % FOLGA, trecho: t.get(r) || [] })).sort((a, b) => a.pagina - b.pagina) })),
    maisLivros: Math.max(0, por.size - primeiros.length),
  };
}

/** Todas as páginas de um livro que têm o texto, em ordem. */
function paginasCom(db, livro, digitado) {
  const q = consulta(termos(digitado));
  if (!q) return [];
  return db.prepare('select rowid r from paginas where paginas match ? and rowid between ? and ? order by rowid').all(q, livro * FOLGA, livro * FOLGA + FOLGA - 1).map((x) => x.r % FOLGA);
}
/** O mesmo, com os trechos, até `limite`. */
function trechosDe(db, livro, digitado, limite = 200) {
  const ps = paginasCom(db, livro, digitado);
  const t = trechos(db, termos(digitado), ps.slice(0, limite).map((p) => livro * FOLGA + p));
  return { paginas: ps.slice(0, limite).map((p) => ({ pagina: p, trecho: t.get(livro * FOLGA + p) || [] })), mais: Math.max(0, ps.length - limite) };
}

/** O livro de um arquivo, se ele está no índice com texto e não mudou desde então. */
function livroDe(db, caminho) {
  const a = db.prepare("select a.livro, a.tamanho, a.data from arquivos a join livros l on l.id = a.livro where a.caminho = ? and (l.situacao = 'pronto' or l.lidas > 0)").get(caminho);
  if (!a) return null;
  try {
    const s = fs.statSync(caminho);
    return s.size === a.tamanho && Math.round(s.mtimeMs) === a.data ? a.livro : null;
  } catch {
    return null;
  }
}

/** Que letras trocadas este PDF usa (sinais, em achados.js), para o leitor marcar o que a busca achou. */
const letrasDe = (db, livro) => db.prepare('select letras from livros where id = ?').get(livro)?.letras || '';

/** Livros cujo título, arquivo ou pasta têm todas as palavras digitadas. */
function porTitulo(livros, digitado) {
  const p = termos(digitado).flatMap((t) => t.palavras);
  if (!p.length) return [];
  return livros.filter((l) => {
    const s = simples(`${l.titulo} ${path.win32.basename(l.caminho)}`);
    return p.every((x) => s.includes(x));
  });
}

module.exports = { FOLGA, abrirBanco, buscar, lerPastas, letrasDe, lista, listarPdfs, livroDe, nomeLimpo, paginasCom, porTitulo, raizDe, tipo, titulo, trecho, trechosDe };
