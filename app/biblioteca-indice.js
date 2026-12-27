// Lê os PDFs das pastas e grava o texto, página por página, no banco de busca.
// Roda num processo à parte (utilityProcess), com prioridade baixa, e termina
// quando não há mais nada a ler. Só abre os PDFs para leitura.
//
// Ordem: primeiro os que já têm texto; depois, com o PC na tomada, os
// digitalizados, pelo leitor de texto do Windows (ocr.ps1). Se parar no meio,
// continua de onde estava.
'use strict';

const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const B = require('./biblioteca.js');
const { limpar, sinais } = require('./achados.js');

/** Página com menos letras que isto não tem texto de verdade. */
const POUCO = 40;
/** Com menos páginas legíveis que esta fração, o PDF é digitalizado. */
const FRACAO = 0.3;
/** Uma varredura completa a mais só remove o que sumiu se a pasta de origem está no ar. */
const existe = (p) => fs.existsSync(p);

/** PDF de uma página em branco, para saber se o leitor funciona neste processo. */
const PROVA = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 9 9]>>endobj\ntrailer<</Root 1 0 R>>';

let pdfjs = null;
/** Carrega o pdf.js e confere que ele lê. Se não ler, o defeito é daqui: para tudo, em vez de marcar cada PDF como estragado. */
async function preparar() {
  await lerPdf(new Uint8Array(Buffer.from(PROVA, 'latin1'))).then(({ pedido }) => pedido.destroy(), (e) => {
    pdfjs = null;
    throw new Error(`o leitor de PDF não iniciou: ${e.message}`);
  });
}
async function lerPdf(dados) {
  if (!pdfjs) {
    // O pdf.js avisa no console que não há tela neste processo. Para ler texto, não faz falta.
    // E só se reconhece no Node se o processo se disser principal; no processo à parte do Electron, não.
    if (process.type && process.type !== 'browser') Object.defineProperty(process, 'type', { value: 'browser', configurable: true });
    const aviso = console.warn;
    console.warn = () => {};
    globalThis.DOMMatrix ??= class {};
    globalThis.Path2D ??= class {};
    globalThis.ImageData ??= class {};
    pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    console.warn = aviso;
  }
  const base = pathToFileURL(path.join(__dirname, 'node_modules', 'pdfjs-dist') + path.sep).href;
  const pedido = pdfjs.getDocument({ data: dados, verbosity: 0, cMapUrl: `${base}cmaps/`, cMapPacked: true, standardFontDataUrl: `${base}standard_fonts/`, disableFontFace: true, useSystemFonts: false, isOffscreenCanvasSupported: false });
  pedido.onPassword = () => pedido.destroy();
  return { pedido, doc: await pedido.promise };
}

/** { paginas, titulo, letras, textos } ou { erro: 'senha' | 'erro' }. Acima do mínimo de páginas, lê todas. */
async function extrair(dados, minimo) {
  let aberto;
  try {
    aberto = await lerPdf(dados);
  } catch (e) {
    return { erro: /password|destroy/i.test(`${e.name} ${e.message}`) ? 'senha' : 'erro' };
  }
  const { pedido, doc } = aberto;
  try {
    const paginas = doc.numPages;
    if (paginas < minimo) return { paginas, titulo: '', textos: [] };
    const meta = await doc.getMetadata().catch(() => null);
    const textos = [];
    for (let n = 1; n <= paginas; n++) {
      try {
        const p = await doc.getPage(n);
        const t = await p.getTextContent();
        textos.push(t.items.map((i) => (i.str || '') + (i.hasEOL ? '\n' : '')).join(''));
        p.cleanup();
      } catch {
        textos.push(''); // uma página estragada não derruba o livro
      }
    }
    const letras = sinais(textos.join('\n'));
    return { paginas, titulo: meta?.info?.Title || '', letras, textos: textos.map((t) => limpar(t, letras)) };
  } finally {
    await pedido.destroy().catch(() => {});
  }
}

/** Arquivo só na nuvem (OneDrive): tem tamanho, mas não ocupa disco. */
const soNaNuvem = (s) => s.size > 4096 && s.blocks === 0;

/**
 * Uma passada completa pelas pastas.
 * avisar({ fase: 'lendo', feitos, total, nome }); parar(): devolve true para interromper.
 */
async function varrer({ db, cfg, avisar = () => {}, parar = () => false }) {
  const guardado = new Map(db.prepare('select caminho, tamanho, data, livro, nuvem from arquivos').all().map((a) => [a.caminho.toLowerCase(), a]));
  const vistos = new Set();
  const novos = [];
  for (const caminho of await B.listarPdfs(cfg)) {
    let s;
    try {
      s = await fs.promises.stat(caminho);
    } catch {
      continue;
    }
    vistos.add(caminho.toLowerCase());
    const a = guardado.get(caminho.toLowerCase());
    const nuvem = soNaNuvem(s);
    if (a && a.tamanho === s.size && a.data === Math.round(s.mtimeMs) && (a.livro !== null || (nuvem && a.nuvem))) continue;
    novos.push({ caminho, tamanho: s.size, data: Math.round(s.mtimeMs), nuvem });
  }

  const anotar = db.prepare('insert or replace into arquivos (caminho, tamanho, data, livro, nuvem) values (?, ?, ?, ?, ?)');
  const porHash = db.prepare('select id from livros where hash = ?');
  const novoLivro = db.prepare('insert into livros (hash, titulo, paginas, situacao, lidas, quando, letras) values (?, ?, ?, ?, ?, ?, ?)');
  const novaPagina = db.prepare('insert into paginas (rowid, texto) values (?, ?)');
  const tudoOuNada = (fn) => {
    db.exec('begin immediate');
    try {
      fn();
      db.exec('commit');
    } catch (e) {
      db.exec('rollback');
      throw e;
    }
  };

  if (novos.some((n) => !n.nuvem)) await preparar();
  let feitos = 0;
  for (const n of novos) {
    if (parar()) break;
    avisar({ fase: 'lendo', feitos: feitos++, total: novos.length, nome: path.basename(n.caminho) });
    if (n.nuvem) {
      anotar.run(n.caminho, n.tamanho, n.data, null, 1);
      continue;
    }
    let dados;
    try {
      dados = await fs.promises.readFile(n.caminho);
    } catch {
      continue; // aberto com trava por outro programa: fica para a próxima
    }
    const hash = createHash('sha256').update(dados).digest('hex');
    const ja = porHash.get(hash);
    if (ja) {
      anotar.run(n.caminho, n.tamanho, n.data, ja.id, 0);
      continue;
    }
    const r = await extrair(new Uint8Array(dados), cfg.minimo);
    const cheias = (r.textos || []).filter((t) => t.length >= POUCO).length;
    const situacao = r.erro || (r.paginas < cfg.minimo ? 'curto' : cheias / r.paginas < FRACAO ? 'digitalizado' : 'pronto');
    tudoOuNada(() => {
      const id = Number(novoLivro.run(hash, B.titulo(r.titulo, n.caminho), r.paginas || 0, situacao, situacao === 'pronto' ? r.paginas : 0, Date.now(), r.letras || '').lastInsertRowid);
      if (situacao === 'pronto') r.textos.forEach((t, i) => t && novaPagina.run(id * B.FOLGA + i + 1, t));
      anotar.run(n.caminho, n.tamanho, n.data, id, 0);
    });
  }

  // Sumiu da pasta: sai da lista. Pasta de origem fora do ar (OneDrive, disco externo): fica tudo como está.
  if (!parar()) {
    tudoOuNada(() => {
      const tirar = db.prepare('delete from arquivos where caminho = ?');
      for (const a of guardado.values()) {
        if (vistos.has(a.caminho.toLowerCase())) continue;
        const raiz = B.raizDe(a.caminho, cfg);
        if (!raiz || existe(raiz)) tirar.run(a.caminho);
      }
      for (const { id } of db.prepare('select id from livros where id not in (select livro from arquivos where livro is not null)').all()) {
        db.prepare('delete from paginas where rowid between ? and ?').run(id * B.FOLGA, id * B.FOLGA + B.FOLGA - 1);
        db.prepare('delete from livros where id = ?').run(id);
      }
    });
  }
  return { novos: novos.length, feitos };
}

const POWERSHELL = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

/** Lê um digitalizado a partir de `inicio`; chama aoLer(página, texto) a cada página. */
function lerImagem(arquivo, inicio, aoLer, parar, fim = 0) {
  return new Promise((ok) => {
    const p = spawn(POWERSHELL, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'ocr.ps1'), '-Arquivo', arquivo, '-Inicio', String(inicio), '-Fim', String(fim)], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    try {
      os.setPriority(p.pid, os.constants.priority.PRIORITY_LOW);
    } catch {
      // sem permissão: segue na prioridade normal
    }
    let resto = '';
    const vigia = setInterval(() => parar() && p.kill(), 500);
    p.stdout.setEncoding('utf8');
    p.stdout.on('data', (d) => {
      const linhas = (resto + d).split('\n');
      resto = linhas.pop();
      for (const l of linhas) {
        try {
          const { p: n, t } = JSON.parse(l);
          aoLer(n, t);
        } catch {
          // linha que não é página
        }
      }
    });
    const acabar = (codigo) => (clearInterval(vigia), ok(codigo));
    p.on('error', () => acabar(-1));
    p.on('close', acabar);
  });
}

/** Passa pelos digitalizados que faltam, do mais curto para o mais longo. */
async function reconhecer({ db, avisar = () => {}, parar = () => false }) {
  const faltam = db.prepare("select l.id, l.paginas, l.lidas, l.titulo, min(a.caminho) caminho from livros l join arquivos a on a.livro = l.id where l.situacao = 'digitalizado' group by l.id order by l.paginas").all();
  const total = faltam.reduce((s, l) => s + l.paginas - l.lidas, 0);
  let feitas = 0;
  const grava = db.prepare('insert or replace into paginas (rowid, texto) values (?, ?)');
  const anda = db.prepare('update livros set lidas = ? where id = ?');
  for (const l of faltam) {
    if (parar()) return;
    let ate = l.lidas;
    await lerImagem(
      l.caminho,
      l.lidas + 1,
      (n, t) => {
        const texto = limpar(t);
        if (texto) grava.run(l.id * B.FOLGA + n, texto);
        anda.run(n, l.id);
        ate = n;
        feitas++;
        avisar({ fase: 'imagem', feitos: feitas, total, nome: l.titulo, id: l.id });
      },
      parar,
    );
    if (ate >= l.paginas) db.prepare("update livros set situacao = 'pronto' where id = ?").run(l.id);
  }
}

module.exports = { extrair, lerImagem, reconhecer, varrer };

// ---------- Processo à parte ----------

if (process.parentPort) {
  const porta = process.parentPort;
  let naTomada = true;
  porta.on('message', async ({ data }) => {
    if (data.tipo === 'energia') return void (naTomada = data.naTomada);
    if (data.tipo !== 'comecar') return;
    naTomada = data.naTomada;
    try {
      os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
    } catch {
      // segue na prioridade normal
    }
    let ultimo = 0;
    const avisar = (a) => {
      // No máximo quatro avisos por segundo.
      if (Date.now() - ultimo < 250) return;
      ultimo = Date.now();
      porta.postMessage({ tipo: 'andamento', ...a });
    };
    let erro = null;
    try {
      const db = B.abrirBanco(data.banco);
      const cfg = B.lerPastas(data.pastas, data.casa);
      await varrer({ db, cfg, avisar });
      porta.postMessage({ tipo: 'lidos' });
      if (data.imagens && naTomada) await reconhecer({ db, avisar, parar: () => !naTomada });
      db.close();
    } catch (e) {
      erro = e.message;
    }
    porta.postMessage({ tipo: 'fim', erro });
    setTimeout(() => process.exit(0), 200);
  });
}
