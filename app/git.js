// O Git do Tyrell, sem Electron: acha o programa e os repositórios, lê estado,
// histórico e diferenças, e faz só quatro coisas: marcar, desmarcar, commit e
// push. Nada aqui descarta mudança, troca de ramo ou força um envio.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

const PADRAO = 'C:\\Program Files\\Git\\cmd\\git.exe';
/** Caminho completo do git.exe, ou null. Pelo nome só, o Windows poderia rodar um git.exe de dentro do repositório. */
function acharGit(variavel = process.env.PATH || process.env.Path || '', padrao = PADRAO) {
  return [padrao, ...variavel.split(';').filter((p) => path.win32.isAbsolute(p)).map((p) => path.join(p, 'git.exe'))].find((p) => fs.existsSync(p)) || null;
}

/** Repositórios logo abaixo da pasta de documentos, em ordem de nome. */
function acharRepos(docs) {
  try {
    return fs
      .readdirSync(docs, { withFileTypes: true })
      .filter((d) => d.isDirectory() && fs.existsSync(path.join(docs, d.name, '.git')))
      .map((d) => ({ nome: d.name, caminho: path.join(docs, d.name) }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  } catch {
    return [];
  }
}

const MAIOR = 32 * 1024 * 1024;
/** Roda o git e devolve { ok, saida, erro }. Nunca falha nem espera senha no terminal. `leitura`: não mexe no índice, para não atrapalhar quem está usando o repositório. */
function rodar(git, pasta, args, { entrada = null, leitura = false, limite = 60_000 } = {}) {
  const base = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GIT_|ELECTRON_|NODE_OPTIONS$)/i.test(k)));
  const env = { ...base, GIT_TERMINAL_PROMPT: '0', ...(leitura && { GIT_OPTIONAL_LOCKS: '0' }) };
  return new Promise((resolve) => {
    const p = execFile(git, ['--literal-pathspecs', '-c', 'core.quotepath=false', ...args], { cwd: pasta, env, windowsHide: true, maxBuffer: MAIOR, timeout: limite, encoding: 'utf8' }, (e, saida, erro) =>
      resolve({ ok: !e, codigo: e ? e.code : 0, saida, erro: String(erro || (e && e.message) || '').trim() }),
    );
    p.stdin.on('error', () => {}); // fechou antes de ler tudo: o código de saída conta
    p.stdin.end(entrada ?? '');
  });
}

// ---------- Estado ----------

const ARGS_ESTADO = ['status', '--porcelain=v2', '--branch', '-z', '--untracked-files=normal'];
/** Lê a saída de ARGS_ESTADO. Um arquivo mudado depois de marcado aparece duas vezes, uma em cada grupo. */
function lerEstado(texto) {
  const r = { ramo: null, vazio: false, remoto: null, frente: 0, atras: 0, itens: [] };
  const campos = texto.split('\0');
  const por = (caminho, x, y, antigo) => {
    if (x !== '.') r.itens.push({ caminho, antigo, letra: x, grupo: 'marcado' });
    if (y !== '.') r.itens.push({ caminho, antigo: null, letra: y, grupo: 'mudou' });
  };
  for (let i = 0; i < campos.length; i++) {
    const c = campos[i];
    const cabeca = /^# branch\.(\S+) (.*)$/s.exec(c);
    if (cabeca) {
      const [, qual, v] = cabeca;
      if (qual === 'head') r.ramo = v === '(detached)' ? null : v;
      else if (qual === 'oid') r.vazio = v === '(initial)';
      else if (qual === 'upstream') r.remoto = v;
      else if (qual === 'ab') [r.frente, r.atras] = v.split(' ').map((n) => Math.abs(Number(n)));
    } else if (c[0] === '1') {
      const p = c.split(' ');
      por(p.slice(8).join(' '), p[1][0], p[1][1], null);
    } else if (c[0] === '2') {
      const p = c.split(' ');
      por(p.slice(9).join(' '), p[1][0], p[1][1], campos[++i]);
    } else if (c[0] === 'u') r.itens.push({ caminho: c.split(' ').slice(10).join(' '), antigo: null, letra: 'U', grupo: 'conflito' });
    else if (c[0] === '?') r.itens.push({ caminho: c.slice(2), antigo: null, letra: '?', grupo: 'mudou' });
  }
  return r;
}

// ---------- Histórico ----------

const ARGS_HISTORICO = ['log', '-z', '-n', '150', '--topo-order', '--format=%H%x1f%P%x1f%ct%x1f%an%x1f%D%x1f%s', 'HEAD', '--branches', '--remotes'];
const lerHistorico = (texto) =>
  texto
    .split('\0')
    .filter(Boolean)
    .map((l) => {
      const [id, pais, quando, autor, refs, titulo] = l.split('\x1f');
      return { id, pais: pais ? pais.split(' ') : [], quando: Number(quando) * 1000, autor, refs: refs ? refs.split(', ').filter((x) => !x.endsWith('/HEAD')) : [], titulo };
    });

/**
 * A faixa de cada commit no desenho. Em cada linha: `col`, a faixa do ponto;
 * `passa`, as que seguem retas; `entra`, as que chegam de cima ao ponto; `sai`,
 * as que descem dele para os pais.
 */
function trilhas(commits) {
  const faixas = [];
  const livre = () => {
    const i = faixas.indexOf(null);
    return i < 0 ? faixas.length : i;
  };
  return commits.map(({ id, pais }) => {
    const entra = faixas.flatMap((h, i) => (h === id ? [i] : []));
    const passa = faixas.flatMap((h, i) => (h && h !== id ? [i] : []));
    const col = entra.length ? entra[0] : livre();
    for (const i of entra) faixas[i] = null;
    const sai = [];
    pais.forEach((p, k) => {
      let i = k === 0 ? col : faixas.indexOf(p);
      if (i < 0) i = livre();
      faixas[i] = p;
      sai.push(i);
    });
    return { col, passa, entra, sai };
  });
}

// ---------- Um repositório ----------

const ehId = (s) => typeof s === 'string' && /^[0-9a-f]{40,64}$/.test(s);
const MAIOR_DIFF = 400_000;
const cortar = (t) => (t.length > MAIOR_DIFF ? `${t.slice(0, MAIOR_DIFF)}\n… cortado aqui: a diferença é grande demais para esta janela.` : t);
const SEM_FILTRO = ['--no-color', '--no-ext-diff', '--no-textconv'];

function abrirRepo(git, pasta) {
  const ler = (args, o) => rodar(git, pasta, args, { leitura: true, ...o });
  const mudar = (args, o) => rodar(git, pasta, args, o);
  const lista = (caminhos) => ({ entrada: caminhos.join('\0') });
  const DA_LISTA = ['--pathspec-from-file=-', '--pathspec-file-nul'];

  async function estado() {
    const r = await ler(ARGS_ESTADO);
    return r.ok ? lerEstado(r.saida) : { erro: r.erro };
  }
  return {
    estado,
    async historico() {
      const r = await ler(ARGS_HISTORICO);
      if (!r.ok) return []; // repositório ainda sem commit
      const commits = lerHistorico(r.saida);
      const t = trilhas(commits);
      return commits.map((c, i) => ({ ...c, trilha: t[i] }));
    },
    /** A diferença de um item do estado. */
    async diferenca({ caminho, antigo, letra, grupo }) {
      if (letra === '?') {
        if (caminho.endsWith('/')) {
          const r = await ler(['ls-files', '--others', '--exclude-standard', '--', caminho]);
          return cortar(`Pasta nova, com estes arquivos:\n\n${r.saida}`);
        }
        const r = await ler(['diff', '--no-index', ...SEM_FILTRO, '--', '/dev/null', caminho]);
        return cortar(r.codigo === 1 ? r.saida : r.erro || r.saida); // 1 = há diferença
      }
      const r = await ler(['diff', ...SEM_FILTRO, ...(grupo === 'marcado' ? ['--cached', '-M'] : []), '--', ...(antigo ? [antigo] : []), caminho]);
      return r.ok ? cortar(r.saida) : r.erro;
    },
    async commit(id) {
      if (!ehId(id)) return '';
      const r = await ler(['show', ...SEM_FILTRO, '--stat', '--patch', '--format=%an, %ad%n%n%B', '--date=format:%d/%m/%Y %H:%M', id]);
      return r.ok ? cortar(r.saida) : r.erro;
    },
    marcar: (itens) => mudar(['add', '-A', ...DA_LISTA], lista(itens.map((x) => x.caminho))),
    // Num arquivo renomeado, os dois nomes estão no índice.
    desmarcar: (itens) => mudar(['reset', '-q', ...DA_LISTA], lista(itens.flatMap((x) => (x.antigo ? [x.antigo, x.caminho] : [x.caminho])))),
    // Os ganchos do repositório rodam, e podem demorar.
    gravar: (mensagem) => mudar(['commit', '-F', '-'], { entrada: mensagem, limite: 600_000 }),
    /** Só o ramo atual, para o remoto dele; sem remoto, cria o de mesmo nome no origin. */
    async enviar() {
      const e = await estado();
      if (e.erro || !e.ramo) return { ok: false, saida: '', erro: e.erro || 'Fora de um ramo: não há o que enviar.' };
      if (!e.remoto) return mudar(['push', '-u', 'origin', `refs/heads/${e.ramo}:refs/heads/${e.ramo}`], { limite: 600_000 });
      const nome = (await ler(['config', '--get', `branch.${e.ramo}.remote`])).saida.trim();
      const destino = (await ler(['config', '--get', `branch.${e.ramo}.merge`])).saida.trim();
      return mudar(['push', nome, `refs/heads/${e.ramo}:${destino}`], { limite: 600_000 });
    },
  };
}

module.exports = { abrirRepo, acharGit, acharRepos, lerEstado, lerHistorico, rodar, trilhas };
