// Janelas do modo mesa: páginas suas e terminal, com a moldura e as cores da
// agenda. Elas dividem a tela entre si (ladrilho.js): abrir, fechar ou minimizar
// uma rearruma as outras. Os arquivos das páginas não mudam: o tema entra por
// cima, pelo tema-paineis.css.
//
// O que uma página guarda (localStorage) fica no perfil deste programa, separado
// do navegador. Por isso toda página tem o botão "navegador".
'use strict';

const { BrowserWindow, WebContentsView, clipboard, dialog, ipcMain, nativeImage, session, shell } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath, pathToFileURL } = require('node:url');
const { dividir } = require('./ladrilho.js');
const R = require('./r.js');

const TOPO = 33;
const BORDA = 5;
const FUNDO = '#0c0d11';
/** Arquivos que uma página pode abrir por link, no programa padrão do Windows. */
const DOCUMENTO = new Set(['.pdf', '.html', '.htm', '.png', '.svg', '.csv', '.xlsx', '.docx', '.md', '.txt']);
const PAGINA = new Set(['.html', '.htm']);

/** Janelas na ordem em que abriram. */
const grupo = [];
let opcoes = { area: null, icone: undefined, erguer: () => {}, terminal: null, r: null, editar: () => {}, abrirArquivo: () => {}, livro: null };
/**
 * area(): espaço das janelas; erguer(win): traz o grupo junto; terminal: { pasta, comando };
 * r: { programa, pasta }, o console do R;
 * editar(arquivo): abre no editor; abrirArquivo(arquivo): abre conforme o tipo;
 * livro: o que o leitor de PDF precisa ({ achar, guardarPagina, escuro, trocarPapel }).
 */
function configurar(o) {
  opcoes = { ...opcoes, ...o };
  // Página aberta do disco não usa câmera, microfone, localização nem avisos.
  session.defaultSession.setPermissionRequestHandler((_wc, qual, responder) => responder(qual === 'clipboard-sanitized-write' || qual === 'fullscreen'));
}

const ehPagina = (alvo) => PAGINA.has(path.extname(alvo).toLowerCase());

/** Link clicado: site vai para o navegador, documento para o programa dele. */
function seguir(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return;
  }
  if (u.protocol === 'https:' || u.protocol === 'http:') shell.openExternal(u.href);
  else if (u.protocol === 'file:' && !u.host && /\.pdf$/i.test(u.pathname)) opcoes.abrirArquivo(fileURLToPath(u));
  else if (u.protocol === 'file:' && DOCUMENTO.has(path.extname(u.pathname).toLowerCase())) shell.openPath(fileURLToPath(u));
}

/** Reparte a área entre as janelas à mostra. */
function arrumar() {
  if (!opcoes.area) return;
  const vis = grupo.filter((w) => !w.isDestroyed() && !w.isMinimized() && !w.isMaximized());
  const caixas = dividir(opcoes.area(), vis.length);
  vis.forEach((w, i) => w.setBounds(caixas[i]));
}

function trazer(win) {
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

/** Moldura com um conteúdo dentro. `tipo`: 'pagina', 'arquivo' (imagem), 'leitor', 'livro' (PDF), 'arquivos', 'biblioteca', 'git', 'terminal', 'r' ou 'graficos'. `botoes`: os da moldura, se não forem os do tipo. `foco`: false abre sem tirar o teclado de onde está. */
function criar({ nome, tipo, preload, plugins = false, mostrar = true, botoes = tipo, foco = true }) {
  // Uma maximizada esconderia a nova: ela volta para a divisão.
  for (const w of grupo) if (w.isMaximized()) w.unmaximize();
  const win = new BrowserWindow({
    ...dividir(opcoes.area(), grupo.length + 1).at(-1),
    minWidth: 300,
    minHeight: 180,
    frame: false,
    show: false,
    title: nome,
    icon: opcoes.icone,
    backgroundColor: FUNDO,
    webPreferences: { preload: path.join(__dirname, 'preload-janela.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  const view = new WebContentsView({ webPreferences: { ...(preload && { preload: path.join(__dirname, preload) }), plugins, contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false } });
  view.setBackgroundColor(FUNDO);
  win.contentView.addChildView(view);
  const dentro = view.webContents;
  const encaixar = () => {
    const { width, height } = win.getContentBounds();
    view.setBounds({ x: BORDA, y: TOPO, width: Math.max(0, width - 2 * BORDA), height: Math.max(0, height - TOPO - BORDA) });
  };
  encaixar();
  win.on('resize', encaixar);
  win.on('focus', () => {
    dentro.focus();
    opcoes.erguer(win);
  });
  win.on('minimize', arrumar);
  win.on('restore', arrumar);
  win.on('unmaximize', arrumar);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  dentro.setWindowOpenHandler(({ url }) => {
    seguir(url);
    return { action: 'deny' };
  });
  win.on('closed', () => {
    grupo.splice(grupo.indexOf(win), 1);
    // O conteúdo é um processo à parte: fechar a janela não basta para soltar a memória.
    if (!dentro.isDestroyed()) dentro.close();
    arrumar();
  });
  win.loadFile(path.join(__dirname, 'janela.html'), { query: { nome, tipo, botoes } });
  win.once('ready-to-show', () => mostrar && (foco ? win.show() : win.showInactive()));
  win.tipo = tipo;
  win.pagina = dentro;
  grupo.push(win);
  arrumar();
  return win;
}

/** Ctrl com W, R, +, - e 0 (`zoom`: false se a página cuida do tamanho dela). Sem isolar, o zoom valeria para todo arquivo local, inclusive a agenda e a barra. */
function teclas(win, { zoom = true } = {}) {
  const pagina = win.pagina;
  pagina.setZoomMode('isolated');
  pagina.on('before-input-event', (e, t) => {
    if (t.type !== 'keyDown' || !t.control || t.alt) return;
    const tecla = t.key.toLowerCase();
    const z = pagina.getZoomFactor();
    if (tecla === 'w') win.close();
    else if (tecla === 'r') pagina.reload();
    else if (!zoom) return;
    else if (tecla === '=' || tecla === '+') pagina.setZoomFactor(Math.min(2, z + 0.1));
    else if (tecla === '-') pagina.setZoomFactor(Math.max(0.5, z - 0.1));
    else if (tecla === '0') pagina.setZoomFactor(1);
    else return;
    e.preventDefault();
  });
}

const aberta = (alvo) => {
  const ja = grupo.find((w) => w.alvo === alvo);
  if (ja) trazer(ja);
  return ja;
};

/** Abre uma página, PDF ou imagem, ou traz para a frente a que já está aberta. `tema`: cores da agenda por cima. */
function abrir({ nome, alvo, mostrar, tema = true }) {
  const ja = aberta(alvo);
  if (ja) return ja;
  const pagina = ehPagina(alvo);
  const win = criar({ nome, tipo: pagina ? 'pagina' : 'arquivo', preload: pagina && tema ? 'preload-pagina.js' : null, plugins: !pagina, mostrar });
  win.alvo = alvo;
  win.pagina.on('will-navigate', (e) => {
    if (e.url.split('#')[0] === pathToFileURL(alvo).href.split('#')[0]) return; // recarregar a própria página
    e.preventDefault();
    seguir(e.url);
  });
  teclas(win);
  win.pagina.loadFile(alvo);
  return win;
}

// ---------- Leitor de Markdown ----------

const MAIOR_TEXTO = 5 * 1024 * 1024;

/** Texto formatado, só para ler; acompanha o arquivo enquanto a janela está aberta. */
function abrirLeitor({ alvo, mostrar }) {
  const ja = aberta(alvo);
  if (ja) return ja;
  const win = criar({ nome: path.basename(alvo), tipo: 'leitor', preload: 'preload-leitor.js', mostrar });
  win.alvo = alvo;
  win.pagina.on('will-navigate', (e) => e.preventDefault());
  teclas(win);
  const pasta = path.dirname(alvo);
  let texto = null;
  win.enviar = (tudo = false) => {
    if (win.isDestroyed() || win.pagina.isDestroyed()) return;
    const manda = (d) => win.pagina.send('leitor-texto', d);
    try {
      if (fs.statSync(alvo).size > MAIOR_TEXTO) return manda({ aviso: 'Arquivo grande demais para o leitor: use o botão editar.' });
      const novo = fs.readFileSync(alvo, 'utf8').replace(/^\uFEFF/, '');
      // Arquivo vazio por um instante: o programa ainda está gravando.
      if (!tudo && (novo === texto || (!novo && texto))) return;
      texto = novo;
      manda({ texto, base: pathToFileURL(pasta + path.sep).href });
    } catch {
      manda({ aviso: 'O arquivo saiu do lugar. O texto abaixo é o último que li.' });
    }
  };
  // Vigia a pasta, não o arquivo: muito programa salva criando outro e trocando.
  let espera = null;
  try {
    const vigia = fs.watch(pasta, (_o, nome) => {
      if (nome && nome.toLowerCase() !== path.basename(alvo).toLowerCase()) return;
      clearTimeout(espera);
      espera = setTimeout(() => win.enviar(), 150);
    });
    vigia.on('error', () => vigia.close());
    win.on('closed', () => {
      clearTimeout(espera);
      vigia.close();
    });
  } catch {
    // pasta que não dá para vigiar: Ctrl+R atualiza
  }
  win.pagina.loadFile(path.join(__dirname, 'leitor.html'));
  return win;
}
const doLeitor = (e) => grupo.find((w) => w.tipo === 'leitor' && w.pagina === e.sender);
ipcMain.on('leitor-pronto', (e) => doLeitor(e)?.enviar(true));
ipcMain.on('leitor-link', (e, href) => {
  const win = doLeitor(e);
  if (!win) return;
  let u;
  try {
    u = new URL(String(href), pathToFileURL(path.dirname(win.alvo) + path.sep));
  } catch {
    return;
  }
  if (u.protocol !== 'file:') seguir(u.href);
  else if (!u.host) opcoes.abrirArquivo(fileURLToPath(u)); // só disco local
});

// ---------- Leitor de PDF ----------

/** Maior pedaço que o leitor pode pedir de uma vez. */
const MAIOR_PEDACO = 16 * 1024 * 1024;
/** Quanto tempo numa página até ela valer como "parei aqui". Vindo da busca, mais: pode ser só uma olhada. */
const PAREI = 2_500;
const PAREI_BUSCA = 30_000;

/** `pagina` e `busca`: onde abrir e o que marcar. Se o PDF já está aberto, a janela dele vai até lá. */
function abrirLivro({ alvo, nome, pagina = null, busca = '', mostrar }) {
  const ja = grupo.find((w) => w.tipo === 'livro' && w.alvo.toLowerCase() === alvo.toLowerCase());
  if (ja) {
    trazer(ja);
    ja.daBusca = Boolean(busca);
    if (pagina || busca) ja.pagina.send('livro-pedido', 'ir', { pagina, busca });
    return ja;
  }
  const win = criar({ nome: nome || path.basename(alvo, path.extname(alvo)), tipo: 'livro', preload: 'preload-livro.js', mostrar });
  win.alvo = alvo;
  win.pedido = { pagina, busca };
  win.daBusca = Boolean(busca);
  // Um PDF pode ter link para qualquer lugar: só site, e no navegador.
  const site = (url) => /^https?:/i.test(url) && seguir(url);
  win.pagina.setWindowOpenHandler(({ url }) => (site(url), { action: 'deny' }));
  win.pagina.on('will-navigate', (e) => (e.preventDefault(), site(e.url)));
  teclas(win, { zoom: false });
  win.parei = null;
  win.anotar = () => {
    clearTimeout(win.espera);
    if (win.parei) opcoes.livro.guardarPagina(alvo, win.parei);
    win.parei = null;
  };
  win.on('closed', () => {
    clearTimeout(win.espera);
    if (!win.daBusca) win.anotar();
    win.arquivo?.close().catch(() => {});
    win.arquivo = null;
  });
  win.pagina.loadFile(path.join(__dirname, 'livro.html'));
  return win;
}
const doLivro = (e) => grupo.find((w) => w.tipo === 'livro' && w.pagina === e.sender);
ipcMain.handle('livro-inicio', async (e) => {
  const win = doLivro(e);
  if (!win) return null;
  try {
    await win.arquivo?.close();
    win.arquivo = await fs.promises.open(win.alvo, 'r');
    const { size } = await win.arquivo.stat();
    win.tamanho = size;
    const { pagina, busca } = win.pedido;
    win.pedido = { pagina: null, busca: '' }; // recarregar volta para onde se parou
    return size ? { tamanho: size, pagina: pagina || opcoes.livro.ondeParou(win.alvo), busca, escuro: opcoes.livro.escuro(), letras: opcoes.livro.letras(win.alvo) } : { erro: 'o arquivo está vazio' };
  } catch {
    win.arquivo = null;
    return { erro: 'o arquivo saiu do lugar' };
  }
});
ipcMain.handle('livro-ler', async (e, inicio, fim) => {
  const win = doLivro(e);
  if (!win || !win.arquivo || !Number.isSafeInteger(inicio) || !Number.isSafeInteger(fim) || inicio < 0 || fim <= inicio || fim - inicio > MAIOR_PEDACO) return null;
  const n = Math.min(fim, win.tamanho) - inicio;
  if (n <= 0) return null;
  const { buffer, bytesRead } = await win.arquivo.read(Buffer.alloc(n), 0, n, inicio);
  return buffer.subarray(0, bytesRead);
});
ipcMain.handle('livro-achar', (e, texto) => {
  const win = doLivro(e);
  return win && typeof texto === 'string' ? opcoes.livro.achar(win.alvo, texto) : null;
});
ipcMain.on('livro-pagina', (e, n) => {
  const win = doLivro(e);
  if (!win || !Number.isInteger(n) || n < 1) return;
  win.parei = n;
  clearTimeout(win.espera);
  win.espera = setTimeout(win.anotar, win.daBusca ? PAREI_BUSCA : PAREI);
});

// ---------- Livros ----------

/** `busca`: já abre procurando isto dentro dos textos. */
function abrirBiblioteca({ mostrar, busca = '' } = {}) {
  const ja = grupo.find((w) => w.tipo === 'biblioteca');
  if (ja) {
    if (busca) ja.pagina.send('bib-pedido', busca);
    trazer(ja);
    return ja;
  }
  const win = criar({ nome: 'Biblioteca', tipo: 'biblioteca', preload: 'preload-biblioteca.js', mostrar });
  win.pagina.on('will-navigate', (e) => e.preventDefault());
  teclas(win);
  win.pagina.loadFile(path.join(__dirname, 'biblioteca.html'), { query: { busca } });
  return win;
}

// ---------- Arquivos ----------

function abrirArquivos({ mostrar } = {}) {
  const ja = grupo.find((w) => w.tipo === 'arquivos');
  if (ja) {
    trazer(ja);
    return ja;
  }
  const win = criar({ nome: 'Arquivos', tipo: 'arquivos', preload: 'preload-arquivos.js', mostrar });
  win.pagina.on('will-navigate', (e) => e.preventDefault());
  teclas(win);
  win.pagina.loadFile(path.join(__dirname, 'arquivos.html'));
  return win;
}
const ehDosArquivos = (e) => grupo.some((w) => w.tipo === 'arquivos' && w.pagina === e.sender);

// ---------- Git ----------

function abrirGit({ mostrar } = {}) {
  const ja = grupo.find((w) => w.tipo === 'git');
  if (ja) {
    trazer(ja);
    return ja;
  }
  const win = criar({ nome: 'Git', tipo: 'git', preload: 'preload-git.js', mostrar });
  win.pagina.on('will-navigate', (e) => e.preventDefault());
  teclas(win);
  win.pagina.loadFile(path.join(__dirname, 'git.html'));
  return win;
}
const ehDoGit = (e) => grupo.some((w) => w.tipo === 'git' && w.pagina === e.sender);

// ---------- Janela de outro programa ----------

/** Põe na divisão uma janela de fora (externa.js). Maximizada sai da divisão; fechada, some dela. */
function adotar(win) {
  const ja = grupo.find((w) => w.tipo === 'externa' && w.h === win.h);
  if (!ja) {
    for (const w of grupo) if (w.isMaximized()) w.unmaximize();
    grupo.push(win);
    require('./externa.js').vigiar(win, {
      mudou() {
        arrumar();
        setTimeout(arrumar, 500); // de novo, depois da animação do Windows
      },
      focou: () => opcoes.erguer(win),
      sumiu: () => {
        grupo.splice(grupo.indexOf(win), 1);
        arrumar();
      },
    });
  }
  if (win.isMinimized() || win.isMaximized()) win.restore();
  win.show();
  win.focus();
  opcoes.erguer(win);
  arrumar();
  // Restaurar e abrir têm animação: acerta de novo quando ela acaba.
  setTimeout(arrumar, 500);
  return ja || win;
}

// ---------- Terminal ----------

/**
 * PowerShell na pasta de trabalho, com o comando já rodando. Quando ele termina, o PowerShell fica.
 * `pergunta`: num terminal novo, o Claude já começa por ela. Num que está aberto,
 * ela só é colada: ele pode estar no meio de outra coisa, e quem envia é o Enter.
 */
function abrirTerminal({ novo = false, mostrar, pergunta = '' } = {}) {
  if (!opcoes.terminal) return null;
  const ja = novo ? null : grupo.find((w) => w.tipo === 'terminal');
  if (ja) {
    if (pergunta) ja.pagina.send('term-colado', pergunta);
    trazer(ja);
    return ja;
  }
  const win = criar({ nome: opcoes.terminal.nome, tipo: 'terminal', preload: 'preload-terminal.js', mostrar });
  win.pergunta = pergunta;
  win.ligar = (medidas) => ligarClaude(win, medidas);
  win.encerrar = encerrar;
  win.pagina.on('will-navigate', (e) => e.preventDefault());
  win.pagina.loadFile(path.join(__dirname, 'terminal.html'));
  win.on('closed', () => win.pty && win.encerrar(win.pty));
  return win;
}

/** Ctrl+C três vezes (interrompe e sai do Claude) e só depois encerra o PowerShell. */
function encerrar(pty) {
  let vivo = true;
  pty.onExit(() => (vivo = false));
  for (const ms of [0, 250, 500]) setTimeout(() => vivo && pty.write('\x03'), ms);
  setTimeout(() => vivo && pty.kill(), 2500);
}

/** Terminal do Claude ou console do R: os dois têm `ligar`. */
const doTerminal = (e) => grupo.find((w) => w.ligar && w.pagina === e.sender);
const inteiro = (v, min, max) => Math.min(max, Math.max(min, Math.floor(Number(v)) || min));

function ligarClaude(win, medidas) {
  const { pasta, comando } = opcoes.terminal;
  // Variáveis de outra sessão do Claude ou do Electron não passam para o terminal.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|WT_|ELECTRON_|NODE_OPTIONS$)/i.test(k)));
  const args = ['-NoLogo', '-NoExit', ...(comando ? ['-Command', win.pergunta ? `${comando} $env:TYRELL_PERGUNTA` : comando] : [])];
  const ligar = (programa) => require('node-pty').spawn(programa, args, { name: 'xterm-256color', ...medidas, cwd: pasta, env: { ...env, COLORTERM: 'truecolor', ...(win.pergunta && { TYRELL_PERGUNTA: win.pergunta }) } });
  try {
    return ligar('pwsh.exe');
  } catch {
    return ligar('powershell.exe');
  }
}

/** Abre o programa do terminal e liga a tela a ele. */
function ligarTela(win) {
  const mandar = (d) => !win.isDestroyed() && !win.pagina.isDestroyed() && win.pagina.send('term-dados', d);
  let pty;
  try {
    pty = win.ligar(win.medidas);
  } catch (erro) {
    mandar(`\r\nNão consegui abrir ${win.tipo === 'r' ? 'o R' : 'o PowerShell'}: ${erro.message}\r\n`);
    return;
  }
  win.pty = pty;
  pty.onData((d) => win.pty === pty && (mandar(d), win.aoFalar?.(d)));
  pty.onExit(() => {
    if (win.pty !== pty) return; // já trocado por outro
    win.pty = null;
    if (win.isDestroyed()) return;
    // Um script pode terminar com quit(): a janela fica, para se ler o que ele escreveu.
    if (win.script) mandar('\r\n\x1b[33mO R fechou.\x1b[0m O botão ↻ na moldura roda o script de novo.\r\n');
    else win.close();
  });
}

ipcMain.on('term-pronto', (e, colunas, linhas) => {
  const win = doTerminal(e);
  if (!win || win.pty) return;
  win.medidas = { cols: inteiro(colunas, 20, 500), rows: inteiro(linhas, 5, 300) };
  ligarTela(win);
});
ipcMain.on('term-teclas', (e, texto) => {
  const win = doTerminal(e);
  if (win && win.pty && typeof texto === 'string') win.pty.write(texto);
});
ipcMain.on('term-tamanho', (e, colunas, linhas) => {
  const win = doTerminal(e);
  if (!win) return;
  win.medidas = { cols: inteiro(colunas, 20, 500), rows: inteiro(linhas, 5, 300) };
  if (win.pty) win.pty.resize(win.medidas.cols, win.medidas.rows);
  if (win.tipo === 'r') anotarColunas(win);
});
ipcMain.handle('term-colar', (e) => (doTerminal(e) ? clipboard.readText() : ''));
ipcMain.on('term-copiar', (e, texto) => doTerminal(e) && typeof texto === 'string' && clipboard.writeText(texto));
ipcMain.on('term-link', (e, url) => doTerminal(e) && seguir(String(url)));

// ---------- R ----------

const PASTA_GRAFICOS = path.join(os.tmpdir(), 'tyrell-r');

/**
 * Console do R. Com `script`, um R novo que o roda e fica aberto com os objetos;
 * se ele já tem janela, ela vem para a frente e nada recomeça (pode estar no meio
 * de uma estimação): repetir é o botão ↻. Sem `script`, o console livre.
 */
function abrirR({ script = null, novo = false, mostrar } = {}) {
  if (!opcoes.r || (script && !R.ehScript(script))) return null;
  const ja = novo ? null : grupo.find((w) => w.tipo === 'r' && (w.script || '').toLowerCase() === (script || '').toLowerCase());
  if (ja) {
    trazer(ja);
    return ja;
  }
  const pasta = script ? R.raizDoScript(script) : opcoes.r.pasta;
  const win = criar({ nome: script ? `R: ${path.basename(script)}` : 'R', tipo: 'r', botoes: script ? 'r-script' : 'r', preload: 'preload-terminal.js', mostrar });
  Object.assign(win, { script, pasta, mostrar });
  win.ligar = (medidas) => {
    fs.mkdirSync(PASTA_GRAFICOS, { recursive: true });
    win.graficos = fs.mkdtempSync(path.join(PASTA_GRAFICOS, 's-'));
    anotarColunas(win);
    vigiarGraficos(win);
    const pty = require('node-pty').spawn(opcoes.r.programa, R.ARGUMENTOS, { name: 'xterm-256color', ...medidas, cwd: pasta, env: R.ambiente(process.env, { script, graficos: win.graficos }) });
    const dir = win.graficos;
    pty.onExit(() => win.graficos !== dir && apagarGraficos(dir));
    // O comando entra quando o R mostra o primeiro sinal de pronto, depois do .Rprofile.
    let inicio = script ? '' : null;
    win.aoFalar = (d) => {
      if (inicio === null) return;
      inicio = (inicio + d).slice(-400);
      if (!/(^|[\r\n])> $/.test(inicio.replace(/\x1b\][^\x07]*\x07|\x1b\[[0-9;?]*[A-Za-z]/g, ''))) return;
      inicio = null;
      pty.write('rodar()\r');
    };
    return pty;
  };
  win.encerrar = encerrarR;
  win.pagina.on('will-navigate', (e) => e.preventDefault());
  win.pagina.loadFile(path.join(__dirname, 'terminal.html'), { query: { tipo: 'r' } });
  win.on('closed', () => {
    win.vigia?.close();
    const dir = win.graficos;
    win.graficos = null;
    if (win.pty) win.encerrar(win.pty);
    else if (dir) apagarGraficos(dir);
    if (win.telaGraficos && !win.telaGraficos.isDestroyed()) win.telaGraficos.close();
  });
  return win;
}

/** O perfil.R lê daqui a largura das tabelas, a cada comando. */
function anotarColunas(win) {
  if (win.graficos) fs.writeFile(path.join(win.graficos, 'colunas'), `${win.medidas.cols}\n`, () => {});
}

/** Interrompe a conta, pede para sair e só depois encerra. */
function encerrarR(pty) {
  let vivo = true;
  pty.onExit(() => (vivo = false));
  pty.write('\x03');
  setTimeout(() => vivo && pty.write('\x03q("no")\r'), 250);
  setTimeout(() => vivo && pty.kill(), 2500);
}

/** R novo na mesma janela: nada do que estava na memória fica. */
function reiniciarR(win) {
  const antigo = win.pty;
  win.pty = null;
  if (antigo) encerrarR(antigo);
  else if (win.graficos) apagarGraficos(win.graficos);
  win.pagina.send('term-limpar');
  ligarTela(win);
  mandarGraficos(win);
}

/** Só apaga pastas de sessão criadas aqui. */
function apagarGraficos(dir) {
  if (path.dirname(dir) === PASTA_GRAFICOS) fs.rm(dir, { recursive: true, force: true, maxRetries: 3 }, () => {});
}
/** Ao abrir o Tyrell: sessões que não fecharam direito. */
function limparGraficos() {
  try {
    for (const n of fs.readdirSync(PASTA_GRAFICOS)) if (n.startsWith('s-')) apagarGraficos(path.join(PASTA_GRAFICOS, n));
  } catch {
    // nada guardado
  }
}

function vigiarGraficos(win) {
  win.vigia?.close();
  let espera = null;
  win.vigia = fs.watch(win.graficos, (_o, nome) => {
    if (!R.ehGrafico(nome)) return;
    clearTimeout(espera);
    espera = setTimeout(() => !win.isDestroyed() && mandarGraficos(win), 100);
  });
  win.vigia.on('error', () => {});
}

const listaGraficos = (win) => {
  try {
    return fs.readdirSync(win.graficos).filter(R.ehGrafico).sort((a, b) => parseInt(a, 10) - parseInt(b, 10)).map((nome) => ({ nome, url: `${pathToFileURL(path.join(win.graficos, nome)).href}?v=${fs.statSync(path.join(win.graficos, nome)).mtimeMs}` }));
  } catch {
    return [];
  }
};

/** Manda a lista para a janela dos gráficos, que abre no primeiro sem tirar o teclado do console. */
function mandarGraficos(win) {
  const lista = listaGraficos(win);
  let tela = win.telaGraficos;
  if (!tela || tela.isDestroyed()) {
    if (!lista.length) return;
    tela = criar({ nome: win.script ? `Gráficos: ${path.basename(win.script)}` : 'Gráficos do R', tipo: 'graficos', preload: 'preload-graficos.js', mostrar: win.mostrar, foco: false });
    tela.console = win;
    win.telaGraficos = tela;
    tela.pagina.on('will-navigate', (e) => e.preventDefault());
    teclas(tela, { zoom: false });
    tela.pagina.loadFile(path.join(__dirname, 'graficos.html'));
    return; // a página pede a lista quando estiver pronta
  }
  tela.pagina.send('graf-lista', lista);
}
const doGraficos = (e) => grupo.find((w) => w.tipo === 'graficos' && w.pagina === e.sender);
ipcMain.on('graf-pronto', (e) => {
  const tela = doGraficos(e);
  if (tela && !tela.console.isDestroyed()) mandarGraficos(tela.console);
});
const arquivoDoGrafico = (e, nome) => {
  const c = doGraficos(e)?.console;
  return c && c.graficos && R.ehGrafico(nome) ? path.join(c.graficos, nome) : null;
};
ipcMain.handle('graf-copiar', (e, nome) => {
  const p = arquivoDoGrafico(e, nome);
  const img = p && nativeImage.createFromPath(p);
  if (!img || img.isEmpty()) return false;
  clipboard.writeImage(img);
  return true;
});
ipcMain.handle('graf-salvar', async (e, nome) => {
  const p = arquivoDoGrafico(e, nome);
  if (!p) return null;
  const tela = doGraficos(e);
  const { script, pasta } = tela.console;
  const sugestao = `${script ? path.basename(script, path.extname(script)) : 'grafico'}_${parseInt(nome, 10)}.png`;
  const r = await dialog.showSaveDialog(tela, { title: 'Salvar o gráfico', defaultPath: path.join(pasta, sugestao), filters: [{ name: 'Imagem PNG', extensions: ['png'] }] });
  if (r.canceled || !r.filePath) return null;
  try {
    await fs.promises.copyFile(p, r.filePath);
    return `Salvo em ${r.filePath}`;
  } catch (erro) {
    return `Não salvou: ${erro.message}`;
  }
});

/** Botões da moldura. */
ipcMain.on('janela', (e, acao) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win || !grupo.includes(win)) return;
  if (acao === 'fechar') win.close();
  else if (acao === 'minimizar') win.minimize();
  else if (acao === 'maximizar') win.isMaximized() ? win.unmaximize() : win.maximize();
  else if (acao === 'navegador' && win.alvo) shell.openPath(win.alvo);
  else if (acao === 'novo') win.tipo === 'r' ? abrirR({ novo: true }) : abrirTerminal({ novo: true });
  else if (acao === 'rodar' && win.tipo === 'r' && win.medidas) reiniciarR(win);
  else if (acao === 'indice' && win.tipo === 'leitor') win.pagina.send('leitor-indice');
  else if (acao === 'editar' && win.tipo === 'leitor') opcoes.editar(win.alvo);
  else if (acao === 'sumario' && win.tipo === 'livro') win.pagina.send('livro-pedido', 'sumario');
  else if (acao === 'papel' && win.tipo === 'livro') {
    const escuro = opcoes.livro.trocarPapel();
    for (const w of grupo) if (w.tipo === 'livro') w.pagina.send('livro-pedido', 'papel', escuro);
  }
});

module.exports = { abrir, abrirArquivos, abrirBiblioteca, abrirGit, abrirLeitor, abrirLivro, abrirR, abrirTerminal, adotar, arrumar, configurar, ehDoGit, ehDosArquivos, ehPagina, grupo, limparGraficos };
