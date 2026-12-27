// Tyrell, o desktop: barra no topo, painel, janelas que dividem a tela, ícone na
// bandeja e início com o Windows. A agenda é um módulo (modulos/agenda.js); a
// página só recebe os dados prontos, pelo preload.
//
//   npm start                          abre o widget
//   npm start -- --dados=painel.json   mostra um painel salvo, sem rede e com o relógio parado nele
//   npm start -- --foto=saida.png      salva a imagem da janela e fecha (com os dados reais ou com --dados)
//   npm start -- --tema=light          tema claro (o padrão é o escuro)
//   Com --dados, para a foto: --aba=lista, --dia=2026-12-10, --recolhido=sim, --macro=macro.json
//   e --paineis=pasta (a pasta de atalhos; fora do ensaio, `atalhos` no config.json)
//   e --origami=sim (a lista zerada hoje); --abertura=sim fotografa também a abertura
//   npm start -- --mesa=nao            o widget do canto (no teste; fora dele, quem manda é o menu da bandeja)
//
// Dois modos. Mesa: painel à esquerda, atrás das janelas, e barra no topo, que
// reserva o próprio espaço. Widget: a janela antiga, no canto de baixo.
//
//   Com --foto, --ensaio-r=../test/ensaio-r.cjs prova o console do R de verdade; --rstudio=sim, também o RStudio.
//
// As opções vêm do ../config.json (config.js). --config=outro.json usa outro arquivo.
// Teste (--dados ou --foto) abre as janelas fora da tela; --a-vista=sim as mostra.

'use strict';

const { app, BrowserWindow, dialog, Tray, Menu, globalShortcut, ipcMain, nativeImage, nativeTheme, screen, shell, safeStorage, powerMonitor } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const { spawn } = require('node:child_process');
const path = require('node:path');
const appbar = require('./appbar.js');
const { buscarMacro } = require('./macro.js');
const { listar, paradaDesde } = require('./paineis.js');
const janela = require('./janela.js');
const { itens, virar } = require('./itens-barra.js');
const externa = require('./externa.js');
const { tipoDe } = require('./tipos.js');
const recentes = require('./recentes.js');
const { acharR, ehScript } = require('./r.js');
const { acharGit } = require('./git.js');
const gitPrincipal = require('./git-principal.js');
const lancador = require('./lancador.js');
const fundos = require('./fundos.js');
const biblioteca = require('./biblioteca-principal.js');
const { lerConfig } = require('./config.js');
const { pixels } = require('./marca/marca.js');
const usoClaude = require('./uso-claude.js');
const contas = require('./foco.js');
const { criarEtapas } = require('./etapas.js');
const { criarAgenda, SemSessao } = require('./modulos/agenda.js');

const LARGURA = 320;
const MARGEM = 12;
const INTERVALO = 60_000;
const LARGURA_PAINEL = 304;
const ALTURA_BARRA = 30;
const FOLGA = 8;
const ATALHO = 'Control+Alt+A';
const ATALHO_TERMINAL = 'Control+Alt+T';
const ATALHO_LIVROS = 'Control+Alt+L';
const ATALHO_LANCADOR = 'Control+Alt+P';
const ATALHO_R = 'Control+Alt+R';
const ATALHO_GIT = 'Control+Alt+G';
const HORA = 3_600_000;

const arg = (nome) => {
  const a = process.argv.find((x) => x.startsWith(`--${nome}=`));
  return a ? a.slice(nome.length + 3) : null;
};
const ARQ_DADOS = arg('dados');
const FOTO = arg('foto');
/** Ensaio: painel salvo, sem rede. Teste: ensaio ou foto. */
const ENSAIO = Boolean(ARQ_DADOS);
const TESTE = Boolean(ARQ_DADOS || FOTO);
const TEMA = arg('tema');
/** Estado inicial da tela no ensaio. */
const TELA = ENSAIO ? { aba: arg('aba'), dia: arg('dia'), origami: arg('origami') === 'sim' } : null;

// Teste não mexe na sessão, nas preferências nem no início com o Windows.
if (TESTE) app.setPath('userData', path.join(app.getPath('temp'), arg('perfil') || 'tyrell-ensaio'));
/** Quanto as janelas de teste ficam longe da tela, para não atrapalhar quem usa o PC. */
const LONGE = TESTE && arg('a-vista') !== 'sim' ? 12_000 : 0;
if (LONGE) app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

// ---------- Configuração, sessão e preferências ----------

const cfg = lerConfig(arg('config') || path.join(__dirname, '..', 'config.json'));
const arq = (nome) => path.join(app.getPath('userData'), nome);

function lerJson(nome, padrao) {
  try {
    return JSON.parse(fs.readFileSync(arq(nome), 'utf8'));
  } catch {
    return padrao;
  }
}
const gravarJson = (nome, valor) => fs.writeFileSync(arq(nome), JSON.stringify(valor));

let pref = { porCima: false, pos: null, inicioDefinido: false, recolhido: false, mesa: true, abertura: true };
const MESA = () => (TESTE ? arg('mesa') !== 'nao' : pref.mesa !== false);
const gravarPref = () => gravarJson('preferencias.json', pref);

/** A sessão fica cifrada pelo Windows (DPAPI), nunca em texto puro. Sem cifra, fica só na memória. */
async function lerSessao() {
  try {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) return null;
    return (await safeStorage.decryptStringAsync(fs.readFileSync(arq('sessao.bin')))).result || null;
  } catch {
    return null;
  }
}
async function gravarSessao(token) {
  try {
    if (await safeStorage.isAsyncEncryptionAvailable()) fs.writeFileSync(arq('sessao.bin'), await safeStorage.encryptStringAsync(token));
  } catch {
    // fica só na memória até fechar
  }
}

// ---------- Agenda ----------

const agenda = criarAgenda({
  ...cfg.agenda,
  guardarSessao: gravarSessao,
  ensaio: ENSAIO ? () => estado.dados : null,
  depois(faltaEntrar) {
    if (!faltaEntrar) return atualizar();
    estado = { ...estado, entrar: true };
    publicar();
  },
});
for (const [nome, fn] of Object.entries(agenda.acoes)) ipcMain.handle(nome, (_e, ...a) => fn(...a));

// ---------- Estado mostrado na página ----------

/** dados: o último /api/painel; desde: quando chegou; offline: a última tentativa falhou. */
let estado = { dados: null, desde: null, offline: false, entrar: false, erro: null, relogioFixo: null, semAgenda: !agenda.ligada, erroConfig: cfg.erro, macro: null, brasil: cfg.brasil || Boolean(ENSAIO && arg('macro')), paineis: [], terminal: Boolean(cfg.terminal), barra: [], menu: 'paineis', recentes: [], code: false, r: false, rstudio: false, git: false, fundos: [], fundo: null };

/** Sem o quadro Brasil, o dólar e a Selic não têm o que mostrar. */
const itensDaBarra = () => itens(pref.barra).filter((i) => estado.brasil || !['dolar', 'selic'].includes(i.id));

const janelas = () => [win, barra, menu].filter((w) => w && !w.isDestroyed());
function publicar() {
  for (const w of janelas()) w.webContents.send('estado', estado);
}

// ---------- Modo mesa: números do Banco Central e uso do PC ----------

let macroCompleto = false;
async function atualizarMacro() {
  if (ENSAIO || !MESA() || !cfg.brasil) return;
  const hoje = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(Date.now());
  const r = await buscarMacro(estado.macro, hoje, Date.now());
  macroCompleto = r.completo;
  interligado('brasil', Boolean(r.macro));
  if (!r.macro) return;
  estado = { ...estado, macro: r.macro };
  gravarJson('macro.json', r.macro);
  publicar();
}
/** De hora em hora; se algo faltou, tenta de novo em 5 minutos. */
function ligarMacro() {
  atualizarMacro().finally(() => setTimeout(ligarMacro, macroCompleto ? HORA : HORA / 12));
}

/** A pasta é relida a cada minuto: são poucos arquivos, e atalho novo aparece sozinho. */
let paineis = [];
function atualizarPaineis() {
  if (!MESA()) return;
  const antes = JSON.stringify(paineis);
  paineis = listar(ENSAIO ? arg('paineis') : cfg.atalhos, (a) => shell.readShortcutLink(a).target, cfg.acentos).map((p) => ({ ...p, parada: paradaDesde(p.alvo, Date.now()) }));
  if (JSON.stringify(paineis) === antes) return;
  estado = { ...estado, paineis: paineis.map((p, id) => ({ id, nome: p.nome, parada: p.parada })) };
  publicar();
}
/** Página vira janela do modo mesa; outro tipo de arquivo abre no programa padrão. */
async function abrirPainel(id) {
  const p = Number.isInteger(id) ? paineis[id] : null;
  if (!p) return;
  fecharMenu();
  if (janela.ehPagina(p.alvo)) {
    janela.abrir({ nome: p.nome, alvo: p.alvo, mostrar: !FOTO });
    return;
  }
  const erro = await shell.openPath(p.arquivo);
  if (erro) console.error('abrir painel:', p.nome, erro);
}

// ---------- Arquivos ----------

const MAX_ABERTOS = 60;
const IMAGEM = /\.(png|jpe?g|gif|webp|svg|bmp)$/i;
/** O que se abriu pela agenda: [{ caminho, quando }]. */
let abertos = null;
/** Os que estão no painel, na ordem em que ele os mostra. */
let noPainel = [];
function atualizarRecentes() {
  if (!MESA()) return [];
  abertos ??= lerJson('abertos.json', []);
  const doPerfil = app.getPath('appData');
  const usados = recentes.juntar([
    recentes.doWindows(path.join(doPerfil, 'Microsoft', 'Windows', 'Recent'), (a) => shell.readShortcutLink(a).target),
    recentes.doCode(path.join(doPerfil, 'Code', 'User', 'History')),
    abertos,
  ]);
  // Imagem fica só na janela Arquivos: uma olhada em dez fotos tomaria o bloco todo.
  const seis = usados.filter((x) => !IMAGEM.test(x.caminho)).slice(0, 6);
  const nomes = (l) => l.map((x) => x.caminho).join('|');
  if (nomes(seis) !== nomes(noPainel)) {
    noPainel = seis;
    estado = { ...estado, recentes: seis.map((x, id) => ({ id, nome: path.basename(x.caminho), onde: path.dirname(x.caminho) })) };
    publicar();
  }
  return usados;
}

/** Fica nos últimos arquivos, do painel e da janela Arquivos. */
function anotarAberto(p) {
  abertos = [{ caminho: p, quando: Date.now() }, ...(abertos ?? lerJson('abertos.json', [])).filter((x) => x.caminho !== p)].slice(0, MAX_ABERTOS);
  gravarJson('abertos.json', abertos);
  // Depois do clique: o bloco do painel não muda de lugar debaixo do mouse.
  setTimeout(atualizarRecentes, 400);
}
/** PDF no leitor da agenda, na página pedida ou onde se parou. */
function abrirPdf(p, { pagina = null, busca = '', nome } = {}) {
  anotarAberto(p);
  janela.abrirLivro({ alvo: p, nome, pagina, busca, mostrar: !FOTO });
}
function abrirLivros() {
  fecharMenu();
  biblioteca.abrir(!FOTO);
}
ipcMain.on('livros', abrirLivros);

/** Abre um arquivo do disco conforme o tipo (tipos.js). Programa não é executado: só mostra onde está. */
async function abrirArquivo(caminho) {
  const p = path.resolve(String(caminho));
  let s;
  try {
    s = fs.statSync(p);
  } catch {
    return;
  }
  if (s.isDirectory()) return void shell.openPath(p);
  const tipo = tipoDe(p);
  if (tipo === 'nada') return void shell.showItemInFolder(p);
  if (/\.rproj$/i.test(p) && estado.rstudio) return void (anotarAberto(p), abrirRStudio(p));
  if (tipo === 'livro') return abrirPdf(p);
  anotarAberto(p);
  if (tipo === 'leitor') return void janela.abrirLeitor({ alvo: p, mostrar: !FOTO });
  if (tipo === 'janela') {
    const painel = paineis.find((x) => x.alvo.toLowerCase() === p.toLowerCase());
    // Página que não é um dos painéis fica com as cores dela.
    return void janela.abrir({ nome: painel ? painel.nome : path.basename(p), alvo: painel ? painel.alvo : p, tema: Boolean(painel), mostrar: !FOTO });
  }
  if (tipo === 'editor') return abrirCode(p);
  const erro = await shell.openPath(p);
  if (erro) console.error('abrir arquivo:', p, erro);
}

/** Onde ficam os projetos: a pasta que contém a do terminal, ou Documentos. */
const pastaDosProjetos = () => (cfg.terminal ? path.dirname(cfg.terminal) : app.getPath('documents'));
/** Atalhos de pasta da janela Arquivos: `lugares` no config.json, ou estes três. */
function lugares() {
  const padrao = [pastaDosProjetos(), cfg.terminal, app.getPath('downloads')].filter(Boolean).map((caminho) => ({ nome: path.basename(caminho) || caminho, caminho }));
  return (cfg.lugares.length ? cfg.lugares : padrao).filter((l) => fs.existsSync(l.caminho));
}
/** Pastas de PDFs da Biblioteca: `biblioteca` no config.json, ou Documentos e Downloads. */
const pastasDaBiblioteca = () => ({ ...cfg.biblioteca, entram: cfg.biblioteca.entram.length ? cfg.biblioteca.entram : [app.getPath('documents'), app.getPath('downloads')] });
/** Script que o console do R pode rodar. */
const roda = (p) => estado.r && ehScript(p);
const absoluto = (p) => typeof p === 'string' && path.win32.isAbsolute(p);
ipcMain.handle('arq-inicio', (e) => (janela.ehDosArquivos(e) ? lugares() : []));
ipcMain.handle('arq-recentes', (e) =>
  janela.ehDosArquivos(e) ? atualizarRecentes().map((x) => ({ nome: path.basename(x.caminho), caminho: x.caminho, onde: path.dirname(x.caminho), quando: x.quando, pasta: false, tamanho: null, tipo: tipoDe(x.caminho), roda: roda(x.caminho) })) : [],
);
ipcMain.handle('arq-pasta', async (e, p) => {
  if (!janela.ehDosArquivos(e) || !absoluto(p)) return { caminho: String(p), pai: null, itens: [], mais: 0, erro: 'Pasta inválida.' };
  const r = await recentes.pasta(p);
  return { ...r, itens: r.itens.map((x) => ({ ...x, tipo: x.pasta ? 'pasta' : tipoDe(x.nome), roda: !x.pasta && roda(x.caminho) })) };
});
ipcMain.on('arq-abrir', (e, p) => janela.ehDosArquivos(e) && absoluto(p) && abrirArquivo(p));
ipcMain.on('arq-rodar', (e, p) => {
  if (!janela.ehDosArquivos(e) || !roda(p) || !fs.existsSync(p)) return;
  anotarAberto(path.resolve(p));
  janela.abrirR({ script: path.resolve(p), mostrar: !FOTO });
});
ipcMain.on('arq-mostrar', (e, p) => janela.ehDosArquivos(e) && absoluto(p) && shell.showItemInFolder(path.resolve(p)));
ipcMain.on('abrir-recente', (_e, id) => Number.isInteger(id) && noPainel[id] && abrirArquivo(noPainel[id].caminho));
ipcMain.on('arquivos', () => {
  fecharMenu();
  janela.abrirArquivos({ mostrar: !FOTO });
});

// ---------- VS Code na divisão da tela ----------

const CODE = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Microsoft VS Code', 'Code.exe');
/** No ensaio, um VS Code separado, com dados próprios: nunca o de quem usa. */
const CODE_TESTE = TESTE ? arg('code-dados') : null;
let pidTeste = null;
const janelasCode = () => externa.procurar(CODE).filter((w) => !TESTE || w.pid === pidTeste);

/** Abre (o arquivo, se houver) no VS Code e põe a janela dele na divisão. O VS Code nunca é fechado daqui. */
async function abrirCode(arquivo = null) {
  fecharMenu();
  if (!fs.existsSync(CODE) || (TESTE && !CODE_TESTE)) return arquivo ? void shell.openPath(arquivo) : undefined;
  const alvo = janelasCode()[0];
  if (arquivo || !alvo) {
    const extra = CODE_TESTE ? ['--user-data-dir', path.join(CODE_TESTE, 'dados'), '--extensions-dir', path.join(CODE_TESTE, 'ext')] : [];
    const pid = abrirFora(CODE, [...extra, ...(arquivo ? ['--reuse-window', arquivo] : [])]);
    pidTeste ??= pid;
  }
  await encaixar(() => janelasCode()[0]);
}
/** Abre um programa solto do Tyrell e sem as variáveis dele. */
function abrirFora(programa, args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ELECTRON_|NODE_OPTIONS$|VSCODE_)/i.test(k)));
  const p = spawn(programa, args, { detached: true, stdio: 'ignore', env });
  p.on('error', (e) => console.error(path.basename(programa), e.message));
  p.unref();
  return p.pid;
}
/** Espera a janela aparecer (até 20 s) e a põe na divisão. */
async function encaixar(achar) {
  let alvo = achar();
  for (let i = 0; i < 80 && !alvo; i++) {
    await new Promise((r) => setTimeout(r, 250));
    alvo = achar();
  }
  if (alvo) janela.adotar(externa.vestir(alvo));
  return Boolean(alvo);
}
ipcMain.on('code', () => abrirCode());

// ---------- R e RStudio ----------

const RSTUDIO = 'C:\\Program Files\\RStudio\\rstudio.exe';
const abrirConsoleR = () => {
  fecharMenu();
  return janela.abrirR({ mostrar: !FOTO });
};
ipcMain.on('r', abrirConsoleR);

/** O RStudio na divisão, como o VS Code: nunca é fechado daqui. `projeto`: um .Rproj, que ele abre numa janela dele. */
async function abrirRStudio(projeto = null) {
  fecharMenu();
  if (!estado.rstudio || (TESTE && arg('rstudio') !== 'sim')) return;
  const antes = new Set(externa.procurar(RSTUDIO).map((w) => String(w.h)));
  if (projeto || !antes.size) abrirFora(RSTUDIO, projeto ? [projeto] : []);
  await encaixar(() => externa.procurar(RSTUDIO).find((w) => !projeto || !antes.has(String(w.h))));
}
ipcMain.on('rstudio', () => abrirRStudio());

// ---------- Git ----------

const abrirGit = () => {
  fecharMenu();
  if (estado.git) janela.abrirGit({ mostrar: !FOTO });
};
ipcMain.on('git', abrirGit);

// ---------- Plano de fundo ----------

/** Sem pasta no config.json, o cenário que vem com o programa. */
const PASTA_FUNDOS = TESTE ? arg('fundos') : cfg.fundos || path.join(__dirname, 'cenario');
let listaFundos = [];
let vendoFundos = false;
function publicarFundos(lista) {
  const antes = listaFundos.map((f) => f.chave).join();
  listaFundos = lista;
  if (antes === lista.map((f) => f.chave).join()) return;
  estado = { ...estado, fundos: lista.map(({ nome, chave }) => ({ nome, chave })), fundo: pref.fundo || null };
  publicar();
}
/** Adapta as imagens novas da pasta. Com tudo pronto, só confere os nomes e as datas. */
async function atualizarFundos() {
  if (!PASTA_FUNDOS || vendoFundos) return;
  vendoFundos = true;
  try {
    const painel = Math.round((FOLGA + LARGURA_PAINEL) * screen.getPrimaryDisplay().scaleFactor);
    publicarFundos(await fundos.atualizar({ pasta: PASTA_FUNDOS, ajustes: cfg.ajustesFundos, prontos: arq('fundos'), tela: { ...fundos.tamanhoDaTela(), painel }, nativeImage }));
  } catch (e) {
    console.error('fundos:', e.message);
  } finally {
    vendoFundos = false;
  }
}

/** Sem chave, o próximo da lista. */
function trocarFundo(chave) {
  const f = chave ? listaFundos.find((x) => x.chave === chave) : listaFundos.length && fundos.proxima(listaFundos, pref.fundo);
  if (!f) return;
  pref.fundo = f.nome;
  gravarPref();
  estado = { ...estado, fundo: f.nome };
  publicar();
  // Ensaio não mexe no Windows.
  if (TESTE) return void console.log(`FUNDO ${f.nome} ${f.arquivo}`);
  fundos.aplicar(f.arquivo).then((ok) => ok || console.error('fundo: o Windows recusou', f.nome), (e) => console.error('fundo:', e.message));
}
ipcMain.on('fundo', (_e, chave) => trocarFundo(typeof chave === 'string' ? chave : null));
ipcMain.handle('miniatura', async (_e, chave) => {
  const f = listaFundos.find((x) => x.chave === chave);
  if (!f) return null;
  const b = await fs.promises.readFile(fundos.miniatura(f.arquivo)).catch(() => null);
  return b && `data:image/jpeg;base64,${b.toString('base64')}`;
});

let cpuAntes = null;
/** Uso da CPU desde a medida anterior e memória ocupada, em %. */
function medir() {
  let livre = 0;
  let total = 0;
  for (const { times } of os.cpus()) {
    livre += times.idle;
    total += times.user + times.nice + times.sys + times.idle + times.irq;
  }
  const cpu = cpuAntes && total > cpuAntes.total ? 100 * (1 - (livre - cpuAntes.livre) / (total - cpuAntes.total)) : null;
  cpuAntes = { livre, total };
  return { cpu, memoria: 100 * (1 - os.freemem() / os.totalmem()) };
}
const medidas = () => ({ ...medir(), agora: Date.now(), claude: usoClaude.resumo(usoClaude.lerArquivo((TESTE && arg('uso')) || undefined), Date.now()) });
let ultimasMedidas = null;
ipcMain.handle('medidas', () => ultimasMedidas ?? { agora: Date.now(), claude: null });
function publicarUso() {
  ultimasMedidas = medidas();
  if (telaUso.aberta()) telaUso.viva().webContents.send('sistema', ultimasMedidas);
  if (barra && !barra.isDestroyed()) barra.webContents.send('sistema', ultimasMedidas);
}

async function atualizar() {
  if (ENSAIO || !agenda.ligada) return;
  try {
    const dados = await agenda.painel();
    estado = { ...estado, dados, desde: Date.now(), offline: false, entrar: false, erro: null };
    gravarJson('ultimo.json', { dados, desde: estado.desde });
    interligado('agenda');
  } catch (e) {
    estado = e instanceof SemSessao ? { ...estado, entrar: true } : { ...estado, offline: true, erro: String(e.message || e).slice(0, 200) };
    interligado('agenda', false);
  }
  publicar();
}

ipcMain.handle('estado', () => estado);

// ---------- Janela ----------

let win = null;
let barra = null;
let menu = null;
let tray = null;
let saindo = false;
let atalhoLigado = false;

function areaDe(ponto) {
  return screen.getDisplayNearestPoint(ponto).workArea;
}

/** Canto de baixo à direita da tela principal. */
function canto() {
  const wa = screen.getPrimaryDisplay().workArea;
  return { x: wa.x + wa.width - LARGURA - MARGEM, base: wa.y + wa.height - MARGEM };
}

/** Muda a altura mantendo a base no lugar: no canto de baixo, o widget cresce para cima. */
function ajustarAltura(altura) {
  if (!win || MESA()) return;
  const b = win.getBounds();
  const wa = areaDe({ x: b.x, y: b.y });
  const h = Math.min(Math.ceil(altura), wa.height - 2 * MARGEM);
  const base = Math.min(b.y + b.height, wa.y + wa.height - MARGEM);
  win.setBounds({ x: b.x, y: Math.max(wa.y + MARGEM, base - h), width: LARGURA, height: h });
}

function voltarAoCanto() {
  const c = canto();
  const b = win.getBounds();
  win.setBounds({ x: c.x, y: c.base - b.height, width: LARGURA, height: b.height });
  pref.pos = null;
  gravarPref();
}

function criarJanela() {
  const c = pref.pos && screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    return pref.pos.x >= a.x && pref.pos.x < a.x + a.width && pref.pos.base > a.y && pref.pos.base <= a.y + a.height;
  })
    ? pref.pos
    : canto();
  const altura = 480;
  const lugar = MESA() ? lugarDoPainel() : { x: c.x, y: c.base - altura, width: LARGURA, height: altura };
  win = new BrowserWindow({
    ...lugar,
    frame: false,
    thickFrame: !MESA(),
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: pref.porCima && !MESA(),
    show: false,
    title: 'Tyrell',
    backgroundColor: MESA() ? FUNDO_MESA : nativeTheme.shouldUseDarkColors ? '#191919' : '#ffffff',
    webPreferences: SEGURO,
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('close', (e) => {
    if (!saindo && !TESTE) {
      e.preventDefault();
      win.hide();
    }
  });
  win.on('moved', () => {
    if (MESA()) return;
    const b = win.getBounds();
    pref.pos = { x: b.x, base: b.y + b.height };
    gravarPref();
  });
  win.on('show', atualizar);
  // No modo mesa o painel é parte da área de trabalho: sem o foco, volta para trás das janelas.
  if (MESA() && !TESTE) win.on('blur', recuarPainel);
  win.loadFile(path.join(__dirname, 'index.html'), MESA() ? { query: { mesa: '1' } } : undefined);
}

// ---------- Abertura ----------

let abertura = null;
let etapas = null;
/** Diz à abertura que um módulo respondeu. Sem abertura, não faz nada. */
const interligado = (id, ok = true) => etapas?.pronto(id, ok);

/** Cobre a tela enquanto os módulos carregam: some quando tudo responde, ou em 4 segundos. */
function abrirAbertura() {
  if (!MESA() || (TESTE ? arg('abertura') !== 'sim' : pref.abertura === false)) return;
  const t = screen.getPrimaryDisplay().bounds;
  etapas = criarEtapas(
    [
      ['barra', 'Barra', 'reservando o topo'],
      agenda.ligada && ['agenda', 'Agenda', 'buscando o dia'],
      cfg.brasil && ['brasil', 'Brasil', 'lendo o Banco Central'],
      ['paineis', 'Painéis', 'lendo os atalhos'],
      ['arquivos', 'Arquivos', 'vendo os últimos'],
      ['biblioteca', 'Biblioteca', 'abrindo o índice'],
      PASTA_FUNDOS && ['fundos', 'Fundos', 'conferindo as imagens'],
    ].filter(Boolean),
    {
      aoMudar: (q) => abertura && !abertura.isDestroyed() && abertura.webContents.send('abertura', q),
      aoFim(motivo) {
        const { ligados, total } = etapas.quadro();
        if (TESTE) console.log(`ABERTURA ${motivo} ${ligados}/${total} em ${Date.now() - comecou} ms`);
        etapas = null;
        if (abertura && !abertura.isDestroyed()) abertura.destroy();
        abertura = null;
      },
    },
  );
  const comecou = Date.now();
  // Um pixel a menos na altura: coberta por inteiro, a tela contaria como "tela cheia" e a barra recuaria.
  abertura = new BrowserWindow({ x: t.x + LONGE, y: t.y, width: t.width, height: t.height - 1, frame: false, thickFrame: false, resizable: false, movable: false, skipTaskbar: true, show: false, title: 'Tyrell: abertura', icon: iconeJanela(), backgroundColor: FUNDO_MESA, webPreferences: { ...SEGURO, preload: path.join(__dirname, 'preload-abertura.js') } });
  abertura.setAlwaysOnTop(true, 'screen-saver');
  abertura.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  abertura.webContents.on('will-navigate', (e) => e.preventDefault());
  abertura.loadFile(path.join(__dirname, 'abertura.html'));
  abertura.once('ready-to-show', () => {
    if (!abertura || abertura.isDestroyed()) return;
    if (TESTE) abertura.showInactive();
    else abertura.show();
    // O Windows corta a janela na área de trabalho: esta chamada a leva até a borda da tela.
    const e = screen.getPrimaryDisplay().scaleFactor;
    const [x, y] = [Math.round((t.x + LONGE) * e), Math.round(t.y * e)];
    appbar.posicionar(abertura, { left: x, top: y, right: x + Math.round(t.width * e), bottom: y + Math.round(t.height * e) - 1 });
  });
}
ipcMain.handle('abertura-quadro', () => etapas?.quadro() ?? { vistos: 1, ligados: 1, total: 1, texto: '' });
ipcMain.on('abertura-fechar', () => etapas?.fechar());

// ---------- Modo mesa: painel e barra ----------

const FUNDO_MESA = '#0c0d11';
const SEGURO = { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false };

/** À esquerda, da barra até o fim da tela principal. */
function lugarDoPainel() {
  const t = screen.getPrimaryDisplay();
  const y = Math.max(t.workArea.y, t.bounds.y + ALTURA_BARRA) + FOLGA;
  return { x: t.workArea.x + FOLGA + LONGE, y, width: LARGURA_PAINEL, height: t.workArea.y + t.workArea.height - FOLGA - y };
}

let registrada = false;
let telaCheia = false;
/** Reserva (de novo) a faixa do topo e acerta as duas janelas. Serve na partida e quando a tela muda. */
function arrumarMesa() {
  if (!barra || barra.isDestroyed() || telaCheia) return;
  const t = screen.getPrimaryDisplay();
  if (registrada) appbar.fixar(barra, Math.round(ALTURA_BARRA * t.scaleFactor));
  else barra.setBounds({ x: t.bounds.x + LONGE, y: t.bounds.y, width: t.bounds.width, height: ALTURA_BARRA });
  if (win && !win.isDestroyed()) win.setBounds(lugarDoPainel());
  janela.arrumar();
}

/** Clicar numa janela da agenda traz as outras e o painel junto, como uma área de trabalho só. */
function erguerMesa(frente) {
  for (const w of [...janela.grupo, win]) {
    if (w && w !== frente && !w.isDestroyed() && w.isVisible() && !w.isMinimized() && !w.isAlwaysOnTop()) appbar.logoAtras(w, frente);
  }
}

/** PowerShell na pasta do TERMINAL (config.json), já com o Claude. */
function abrirTerminal() {
  fecharMenu();
  janela.abrirTerminal({ mostrar: !FOTO });
}

let arrumando = null;
function arrumarLogo() {
  clearTimeout(arrumando);
  arrumando = setTimeout(arrumarMesa, 250);
}

function criarBarra() {
  const t = screen.getPrimaryDisplay();
  barra = new BrowserWindow({
    x: t.bounds.x + LONGE,
    y: t.bounds.y,
    width: t.bounds.width,
    height: ALTURA_BARRA,
    type: 'toolbar',
    frame: false,
    thickFrame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    focusable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    title: 'Tyrell: barra',
    backgroundColor: FUNDO_MESA,
    webPreferences: SEGURO,
  });
  barra.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  barra.webContents.on('will-navigate', (e) => e.preventDefault());
  barra.loadFile(path.join(__dirname, 'barra.html'));
  barra.once('ready-to-show', () => {
    barra.showInactive();
    interligado('barra');
    publicarFoco();
    if (TESTE) return;
    registrada = appbar.registrar(barra);
    arrumarMesa();
    arrumarLogo();
  });
  if (TESTE || !appbar.disponivel) return;
  barra.hookWindowMessage(appbar.AVISO, (oQue, valor) => {
    const n = oQue.readUInt32LE(0);
    if (n === 1) arrumarLogo();
    // Vídeo ou apresentação em tela cheia: a barra sai da frente e depois volta.
    if (n === 2) {
      telaCheia = valor.readUInt32LE(0) !== 0;
      barra.setAlwaysOnTop(!telaCheia);
      if (telaCheia) appbar.paraTras(barra);
      else arrumarLogo();
    }
  });
  // O Explorer reiniciou: a reserva se perdeu.
  barra.hookWindowMessage(appbar.avisoExplorer(), () => {
    registrada = appbar.registrar(barra);
    arrumarLogo();
  });
  screen.on('display-metrics-changed', arrumarLogo);
  screen.on('display-added', arrumarLogo);
  screen.on('display-removed', arrumarLogo);
}

/** À direita do painel, da barra até embaixo. Com a agenda minimizada, a largura toda. */
function lugarDaJanela() {
  const p = lugarDoPainel();
  const a = screen.getPrimaryDisplay().workArea;
  const x = pref.minimizada ? p.x : p.x + p.width + FOLGA;
  return { x, y: p.y, width: a.x + LONGE + a.width - FOLGA - x, height: p.height };
}

/** Lista que desce do botão "Painéis" da barra. Some ao escolher, com Esc ou ao perder o foco. */
let menuFechouEm = 0;
/** tipo: 'paineis' (botão da barra), 'barra' (botão direito: o que aparece nela) ou 'fundos' (miniaturas). */
function alternarMenu(x, tipo = 'paineis') {
  const n = tipo === 'barra' ? estado.barra.length : tipo === 'fundos' ? estado.fundos.length : paineis.length;
  if (!n) return;
  const mesmo = estado.menu === tipo;
  if (mesmo && menu && !menu.isDestroyed() && menu.isVisible()) return menu.hide();
  // O clique no botão já tirou o foco do menu aberto: este é o clique que o fecha.
  if (mesmo && Date.now() - menuFechouEm < 250) return;
  estado = { ...estado, menu: tipo };
  if (!menu || menu.isDestroyed()) {
    menu = new BrowserWindow({ width: 220, height: 100, frame: false, thickFrame: false, resizable: false, movable: false, skipTaskbar: true, alwaysOnTop: true, show: false, title: 'Painéis', backgroundColor: FUNDO_MESA, webPreferences: SEGURO });
    menu.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    menu.webContents.on('will-navigate', (e) => e.preventDefault());
    menu.on('blur', () => menu.hide());
    menu.on('hide', () => (menuFechouEm = Date.now()));
    menu.loadFile(path.join(__dirname, 'menu.html'));
  }
  const b = screen.getPrimaryDisplay().bounds;
  menu.setBounds({ x: Math.round(b.x + Math.min(x, b.width - 220)), y: b.y + ALTURA_BARRA, width: 220, height: Math.min(lugarDoPainel().height, tipo === 'fundos' ? 12 + 70 * Math.ceil(n / 2) : 15 + 28 * n) });
  publicar();
  const mostrarMenu = () => (menu.show(), menu.focus());
  if (menu.webContents.isLoading()) menu.once('ready-to-show', mostrarMenu);
  else mostrarMenu();
}

function fecharMenu() {
  if (menu && !menu.isDestroyed()) menu.hide();
}

// ---------- Janelinhas da barra: o uso do Claude e o foco ----------

/** Janelinha que desce da barra e some com Esc, com outro clique ou ao perder o foco. */
function janelinha({ titulo, pagina, largura: L, altura: A, aoMostrar }) {
  let w = null;
  let fechouEm = 0;
  const viva = () => (w && !w.isDestroyed() ? w : null);
  return {
    viva,
    aberta: () => Boolean(viva() && w.isVisible()),
    fechar: () => viva() && w.hide(),
    /** `x`: o meio da janelinha, a partir da esquerda da tela. Sem ele, no meio da tela. */
    alternar(x = screen.getPrimaryDisplay().bounds.width / 2) {
      if (this.aberta()) return w.hide();
      // Como no menu: o clique que tirou o foco é o mesmo que fecha.
      if (Date.now() - fechouEm < 250) return;
      const b = screen.getPrimaryDisplay().bounds;
      const lugar = { x: Math.round(b.x + LONGE + Math.max(0, Math.min(x - L / 2, b.width - L - FOLGA))), y: b.y + ALTURA_BARRA, width: L, height: A };
      if (!viva()) {
        w = new BrowserWindow({ ...lugar, frame: false, thickFrame: false, resizable: false, movable: false, skipTaskbar: true, alwaysOnTop: true, show: false, title: titulo, backgroundColor: FUNDO_MESA, webPreferences: SEGURO });
        w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
        w.webContents.on('will-navigate', (e) => e.preventDefault());
        w.on('blur', () => TESTE || w.hide());
        w.on('hide', () => (fechouEm = Date.now()));
        w.loadFile(path.join(__dirname, pagina));
      }
      w.setBounds(lugar);
      const mostrarJanelinha = () => {
        if (TESTE) w.showInactive();
        else (w.show(), w.focus());
        aoMostrar?.();
      };
      if (w.webContents.isLoading()) w.once('ready-to-show', mostrarJanelinha);
      else mostrarJanelinha();
    },
  };
}

const telaUso = janelinha({ titulo: 'Tyrell: uso do Claude', pagina: 'uso.html', largura: 462, altura: 396, aoMostrar: () => publicarUso() });
ipcMain.on('uso', (_e, x) => telaUso.alternar(Number(x) || 0));
ipcMain.on('fechar-uso', telaUso.fechar);

// ---------- Cronômetro de foco ----------

const telaFoco = janelinha({ titulo: 'Tyrell: foco', pagina: 'foco.html', largura: 290, altura: 420, aoMostrar: () => publicarFoco() });
let foco = null;
let batida = null;
const quadroFoco = () => ({ foco: contas.retrato(foco, Date.now()), tempos: contas.TEMPOS });
function publicarFoco() {
  const q = quadroFoco();
  if (barra && !barra.isDestroyed()) barra.webContents.send('foco', q);
  if (telaFoco.aberta()) telaFoco.viva().webContents.send('foco', q);
}
/** Guarda, mostra e só mantém a batida de um segundo enquanto o tempo corre. */
function mudarFoco(novo) {
  foco = novo;
  clearInterval(batida);
  if (!TESTE) gravarJson('foco.json', foco);
  if (foco && foco.desde !== null) batida = setInterval(baterFoco, 1000);
  publicarFoco();
}
function baterFoco() {
  if (contas.retrato(foco, Date.now()).acabou) {
    clearInterval(batida);
    if (!TESTE) gravarJson('foco.json', null);
    tray?.displayBalloon({ title: 'Foco terminado', content: `Foram ${contas.retrato(foco, Date.now()).minutos} minutos. Hora da pausa.`, icon: iconeJanela(), noSound: false });
  }
  publicarFoco();
}
const comecarFoco = (minutos) => {
  const f = contas.comecar(minutos, Date.now());
  if (f) mudarFoco(f);
};
ipcMain.handle('foco', quadroFoco);
ipcMain.on('foco-janela', (_e, x) => telaFoco.alternar(Number(x) || 0));
ipcMain.on('foco-comecar', (_e, minutos) => comecarFoco(minutos));
ipcMain.on('foco-pausar', () => foco && !contas.retrato(foco, Date.now()).acabou && mudarFoco(contas.alternar(foco, Date.now())));
ipcMain.on('foco-encerrar', () => mudarFoco(null));
ipcMain.on('fechar-foco', telaFoco.fechar);

// ---------- Lançador ----------

const LARGURA_LANCADOR = 640;
const ALTURA_CAMPO = 76;
let telaLancador = null;
let programas = [];
/** Arquivos pelo nome, relidos ao abrir o lançador: leva uns décimos de segundo. */
let arquivosDoDisco = [];
let lendoArquivos = null;
/** A última resposta. O número evita abrir o item de uma lista que já mudou. */
let respostaLancador = { vez: 0, itens: [] };

const ACOES = [
  { id: 'arquivos', icone: 'pasta', nome: 'Arquivos', faz: () => janela.abrirArquivos({ mostrar: !FOTO }) },
  { id: 'livros', icone: 'livro', nome: 'Biblioteca', dica: 'Ctrl+Alt+L', faz: () => abrirLivros() },
  { id: 'claude', icone: 'claude', nome: 'Claude', dica: 'Ctrl+Alt+T', vale: () => Boolean(cfg.terminal), faz: () => abrirTerminal() },
  { id: 'code', icone: 'code', nome: 'VS Code', vale: () => estado.code, faz: () => abrirCode() },
  { id: 'r', icone: 'r', nome: 'R', dica: 'Ctrl+Alt+R', vale: () => estado.r, faz: abrirConsoleR },
  { id: 'rstudio', icone: 'rstudio', nome: 'RStudio', vale: () => estado.rstudio, faz: () => abrirRStudio() },
  { id: 'git', icone: 'git', nome: 'Git', dica: 'Ctrl+Alt+G', vale: () => estado.git, faz: abrirGit },
  { id: 'foco', icone: 'foco', nome: 'Foco', dica: 'ou “foco 40”', faz: () => telaFoco.alternar() },
  { id: 'fundo', icone: 'fundo', nome: 'Próximo plano de fundo', vale: () => listaFundos.length > 0, faz: () => trocarFundo() },
  { id: 'painel', icone: 'agenda', nome: 'Painel da agenda', dica: 'Ctrl+Alt+A', faz: () => naFrente || alternarPainel() },
];

function lerArquivos() {
  lendoArquivos ??= lancador
    .listarArquivos([pastaDosProjetos(), app.getPath('downloads'), path.join(app.getPath('home'), 'OneDrive')], { fora: cfg.foraDoLancador })
    .then((l) => (arquivosDoDisco = l))
    .finally(() => (lendoArquivos = null));
  return lendoArquivos;
}

/** Os últimos usados na frente, sem repetir. São lidos uma vez por abertura. */
let usadosHaPouco = [];
function lerUsados() {
  usadosHaPouco = atualizarRecentes().filter((x) => !IMAGEM.test(x.caminho)).map((x) => ({ nome: path.basename(x.caminho), caminho: x.caminho, onde: path.basename(path.dirname(x.caminho)), recente: true }));
}
function arquivosDoLancador() {
  const vistos = new Set(usadosHaPouco.map((x) => x.caminho.toLowerCase()));
  return [...usadosHaPouco, ...arquivosDoDisco.filter((x) => !vistos.has(x.caminho.toLowerCase()))];
}

function criarLancador() {
  telaLancador = new BrowserWindow({ width: LARGURA_LANCADOR, height: ALTURA_CAMPO, frame: false, thickFrame: false, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, show: false, title: 'Tyrell: lançador', icon: iconeJanela(), backgroundColor: FUNDO_MESA, webPreferences: SEGURO });
  telaLancador.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  telaLancador.webContents.on('will-navigate', (e) => e.preventDefault());
  telaLancador.on('blur', () => TESTE || fecharLancador());
  telaLancador.loadFile(path.join(__dirname, 'lancador.html'));
}
function fecharLancador() {
  if (telaLancador && !telaLancador.isDestroyed()) telaLancador.hide();
}
/** Na tela em que o mouse está, no terço de cima: a lista cresce para baixo sem o campo sair do lugar. */
function lugarDoLancador(altura) {
  const a = LONGE ? screen.getPrimaryDisplay().workArea : screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  const y = a.y + Math.round(a.height * 0.14);
  return { x: Math.round(a.x + LONGE + (a.width - LARGURA_LANCADOR) / 2), y, width: LARGURA_LANCADOR, height: Math.round(Math.min(Math.max(altura, ALTURA_CAMPO), a.y + a.height - FOLGA - y)) };
}
function alternarLancador() {
  if (!telaLancador || telaLancador.isDestroyed()) criarLancador();
  if (telaLancador.isVisible()) return fecharLancador();
  fecharMenu();
  // A lista de arquivos nova chega enquanto se digita; até lá, vale a anterior.
  lerArquivos();
  lerUsados();
  const mostrarLancador = () => {
    telaLancador.setBounds(lugarDoLancador(ALTURA_CAMPO));
    if (TESTE) telaLancador.showInactive();
    else (telaLancador.show(), telaLancador.focus());
    telaLancador.webContents.send('lancador-aberto');
  };
  if (telaLancador.webContents.isLoading()) telaLancador.webContents.once('did-finish-load', mostrarLancador);
  else mostrarLancador();
}

const doLancador = (e) => Boolean(telaLancador && !telaLancador.isDestroyed() && telaLancador.webContents === e.sender);
ipcMain.on('lancador', alternarLancador);
ipcMain.on('lancador-fechar', fecharLancador);
ipcMain.on('lancador-altura', (e, h) => doLancador(e) && Number.isFinite(h) && telaLancador.setBounds(lugarDoLancador(h)));
ipcMain.handle('lancador-buscar', async (e, digitado) => {
  if (!doLancador(e)) return { vez: 0, itens: [] };
  if (!arquivosDoDisco.length) await lerArquivos();
  const achados = lancador.montar(String(digitado).slice(0, 300), {
    acoes: ACOES.filter((a) => !a.vale || a.vale()).map(({ id, icone, nome, dica }) => ({ id, icone, nome, dica })),
    paineis: paineis.map((p, id) => ({ nome: p.nome, id })),
    programas,
    arquivos: arquivosDoLancador(),
    livros: biblioteca.procurar,
    agenda: agenda.ligada,
    terminal: Boolean(cfg.terminal),
  });
  respostaLancador = { vez: respostaLancador.vez + 1, itens: achados };
  return { vez: respostaLancador.vez, itens: achados.map(({ grupo, tipo, icone, nome, dica, texto }) => ({ grupo, tipo, icone, nome, dica, texto })) };
});
ipcMain.on('lancador-abrir', (e, vez, i) => {
  const x = doLancador(e) && vez === respostaLancador.vez ? respostaLancador.itens[i] : null;
  if (!x) return;
  fecharLancador();
  if (TESTE) console.log(`LANCADOR ${x.tipo} ${x.nome}`);
  if (x.tipo === 'acao') ACOES.find((a) => a.id === x.id).faz();
  else if (x.tipo === 'foco') comecarFoco(x.minutos);
  else if (x.tipo === 'painel') abrirPainel(x.id);
  else if (x.tipo === 'livro') biblioteca.abrirLivro(x.id);
  else if (x.tipo === 'arquivo') abrirArquivo(x.caminho);
  else if (x.tipo === 'pdfs') biblioteca.abrir(!FOTO, x.texto);
  else if (x.tipo === 'claude') janela.abrirTerminal({ mostrar: !FOTO, pergunta: x.texto });
  // Só o que veio do menu Iniciar, e pelo Windows: nunca um arquivo .exe achado no disco.
  else if (x.tipo === 'programa' && !TESTE) spawn('explorer.exe', [`shell:AppsFolder\\${x.id}`], { detached: true, stdio: 'ignore' }).on('error', (erro) => console.error('programa:', x.nome, erro.message)).unref();
});
/** Com a tela já pronta: deixa a janela carregada e as listas lidas, para o primeiro uso abrir na hora. */
function aquecerLancador() {
  if (!telaLancador || telaLancador.isDestroyed()) criarLancador();
  lerArquivos();
  return lancador.listarProgramas().then((l) => l.length && (programas = l));
}

let naFrente = false;
/** Esconde o painel e reparte a tela inteira entre as janelas abertas. A barra fica. */
function minimizar() {
  if (!MESA() || !win || pref.minimizada) return;
  naFrente = false;
  win.setAlwaysOnTop(false);
  win.hide();
  pref.minimizada = true;
  gravarPref();
  janela.arrumar();
}
ipcMain.on('minimizar', minimizar);

/** O painel volta para trás das janelas, que é o lugar dele. */
function recuarPainel() {
  naFrente = false;
  win.setAlwaysOnTop(false);
  // Foco numa janela da agenda: o painel fica junto dela, não atrás dos outros programas.
  const foco = BrowserWindow.getFocusedWindow();
  if (foco && janela.grupo.includes(foco)) appbar.logoAtras(win, foco);
  else appbar.paraTras(win);
}
/**
 * Atalho, clique na barra ou na bandeja: painel para a frente; de novo, para
 * trás. Fica por cima enquanto estiver na frente porque o Windows pode negar o
 * foco, e sem isso ele continuaria escondido.
 */
function alternarPainel() {
  if (!win) return;
  if (pref.minimizada) {
    pref.minimizada = false;
    gravarPref();
    naFrente = false;
    janela.arrumar();
  }
  if (naFrente) {
    win.blur();
    recuarPainel();
    return;
  }
  naFrente = true;
  win.setAlwaysOnTop(true);
  win.show();
  win.focus();
}

/** Troca de modo: reabre o programa, que é mais simples e mais seguro do que remontar as janelas. */
function trocarModo(mesa) {
  pref.mesa = mesa;
  gravarPref();
  saindo = true;
  app.relaunch();
  app.quit();
}

function mostrar() {
  if (!win) return;
  if (MESA()) return naFrente ? undefined : alternarPainel();
  win.show();
  win.focus();
}

/** Clique na bandeja: esconde se está na frente; senão traz para a frente. */
function alternar() {
  if (MESA()) return alternarPainel();
  if (win.isVisible() && win.isFocused()) win.hide();
  else mostrar();
}

ipcMain.on('altura', (_e, h) => {
  if (Number.isFinite(h) && h > 40) ajustarAltura(h);
});
ipcMain.on('ocultar', () => win && win.hide());
/** Clique na barra. A barra não toma o foco, então dá para saber se o painel o tinha. */
ipcMain.on('painel', alternarPainel);
ipcMain.on('abrir', (_e, id) => abrirPainel(id));
ipcMain.on('terminal', abrirTerminal);
ipcMain.on('menu-paineis', (_e, x) => alternarMenu(Number(x) || 0));
ipcMain.on('menu-barra', (_e, x) => alternarMenu(Number(x) || 0, 'barra'));
ipcMain.on('menu-fundos', (_e, x) => alternarMenu(Number(x) || 0, 'fundos'));
ipcMain.on('fechar-menu', fecharMenu);
ipcMain.on('barra-item', (_e, id) => virarItem(String(id)));
/** Liga ou desliga um item da barra, e guarda a escolha. */
function virarItem(id) {
  pref.barra = virar(pref.barra, id);
  gravarPref();
  estado = { ...estado, barra: itensDaBarra() };
  publicar();
}
/** O tema dos painéis e, depois dele, o de `temaPaineis` no config.json. São lidos na hora em que a janela abre. */
ipcMain.on('tema-paineis', (e) => {
  let css = fs.readFileSync(path.join(__dirname, 'tema-paineis.css'), 'utf8');
  try {
    if (cfg.temaPaineis) css += `\n${fs.readFileSync(cfg.temaPaineis, 'utf8')}`;
  } catch (erro) {
    console.error('temaPaineis:', erro.message);
  }
  e.returnValue = css;
});
const itensPaineis = () => paineis.map((p, id) => ({ label: p.nome, click: () => abrirPainel(id) }));
ipcMain.on('recolhido', (_e, v) => {
  pref.recolhido = v === true;
  gravarPref();
});
ipcMain.handle('recolhido', () => (ENSAIO ? arg('recolhido') === 'sim' : pref.recolhido === true));

// Primeira pintura: mostra a janela (ou tira a foto e fecha).
ipcMain.on('pronto', async () => {
  if (!FOTO) {
    if (MESA() && pref.minimizada) return;
    if (!win.isVisible()) win.showInactive();
    if (MESA() && !TESTE) appbar.paraTras(win);
    return;
  }
  win.showInactive();
  // Com dados reais, espera a resposta da agenda (até 30 s).
  for (let i = 0; i < 60 && !ENSAIO && agenda.ligada && !estado.dados && !estado.erro && !estado.entrar; i++) await new Promise((r) => setTimeout(r, 500));
  await new Promise((r) => setTimeout(r, 800));
  if (arg('grafico') === 'sim') {
    telaUso.alternar(900);
    await new Promise((r) => setTimeout(r, 1500));
    fs.writeFileSync(path.resolve(FOTO.replace(/\.png$/, '-uso.png')), (await telaUso.viva().webContents.capturePage()).toPNG());
  }
  // --foco=0,50,100: uma foto da janelinha e da barra em cada ponto (em %) de um foco de 25 minutos.
  for (const p of (arg('foco') || '').split(',').filter(Boolean)) {
    mudarFoco({ total: 1_500_000, corrido: 0, desde: Date.now() - 15_000 * Number(p) });
    if (!telaFoco.aberta()) telaFoco.alternar(500);
    await new Promise((r) => setTimeout(r, 1300));
    for (const [nome, w] of [['foco', telaFoco.viva()], ['foco-barra', barra]]) fs.writeFileSync(path.resolve(FOTO.replace(/\.png$/, `-${nome}${p}.png`)), (await w.webContents.capturePage()).toPNG());
  }
  // --lancador="hotel|calc": uma foto por busca. --lancador-tecla=Up,Control+Enter aperta as teclas no fim.
  if (arg('lancador') !== null) {
    await aquecerLancador();
    alternarLancador();
    await new Promise((r) => setTimeout(r, 1200));
    const wc = telaLancador.webContents;
    for (const [k, texto] of arg('lancador').split('|').entries()) {
      await wc.executeJavaScript(`document.getElementById('texto').select()`);
      if (texto) await wc.insertText(texto);
      await new Promise((r) => setTimeout(r, 900));
      fs.writeFileSync(path.resolve(FOTO.replace(/\.png$/, `-lancador${k}.png`)), (await wc.capturePage()).toPNG());
    }
    const teclas = (arg('lancador-tecla') || '').split(',').filter(Boolean);
    for (const t of teclas) {
      const [tecla, ...mais] = t.split('+').reverse();
      for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: tecla, modifiers: mais });
      await new Promise((r) => setTimeout(r, 150));
    }
    if (teclas.length) {
      await new Promise((r) => setTimeout(r, 1000));
      janela.grupo[0]?.showInactive?.();
      await new Promise((r) => setTimeout(r, 2500));
      console.log(`JANELAS ${janela.grupo.map((w) => w.tipo).join(' ') || '-'}; lançador ${telaLancador.isVisible() ? 'aberto' : 'fechado'}`);
      if (telaLancador.isVisible()) fs.writeFileSync(path.resolve(FOTO.replace(/\.png$/, '-lancador-fim.png')), (await wc.capturePage()).toPNG());
      const b = janela.grupo[0];
      if (b && b.pagina) fs.writeFileSync(path.resolve(FOTO.replace(/\.png$/, '-lancador-janela.png')), (await b.pagina.capturePage()).toPNG());
    }
  }
  if (arg('ensaio-r') !== null) await require(path.resolve(arg('ensaio-r')))({ janela, abrirRStudio, externa, RSTUDIO }).catch((e) => console.error('FALHA ', e));
  if (arg('ensaio-git') !== null) await require(path.resolve(arg('ensaio-git')))({ janela }).catch((e) => console.error('FALHA ', e));
  if (abertura) {
    fs.writeFileSync(path.resolve(FOTO.replace(/\.png$/, '-abertura.png')), (await abertura.webContents.capturePage()).toPNG());
    while (abertura) await new Promise((r) => setTimeout(r, 100));
  }
  const img = await win.webContents.capturePage();
  fs.writeFileSync(path.resolve(FOTO), img.toPNG());
  if (barra) fs.writeFileSync(path.resolve(FOTO.replace(/\.png$/, '-barra.png')), (await barra.webContents.capturePage()).toPNG());
  const wa = areaDe(win.getBounds());
  console.log(`altura ${win.getBounds().height} de ${wa.height - 2 * MARGEM}`);
  saindo = true;
  app.quit();
});

// ---------- Bandeja e início com o Windows ----------

/** A pirâmide, desenhada em pixels: não depende de arquivo de imagem. */
const iconeBandeja = () => nativeImage.createFromBitmap(Buffer.from(pixels(32)), { width: 32, height: 32, scaleFactor: 2 });
const iconeJanela = () => nativeImage.createFromBitmap(Buffer.from(pixels(64)), { width: 64, height: 64 });

const itemDeInicio = () => ({ path: process.execPath, args: [app.getAppPath()] });
const iniciaComWindows = () => app.getLoginItemSettings(itemDeInicio()).openAtLogin;
function inicioComWindows(ligar) {
  app.setLoginItemSettings({ ...itemDeInicio(), openAtLogin: ligar });
}

function menuBandeja() {
  const mesa = MESA();
  return Menu.buildFromTemplate([
    { label: mesa ? 'Painel para a frente' : win.isVisible() ? 'Ocultar' : 'Mostrar', accelerator: mesa && atalhoLigado ? ATALHO : undefined, click: alternar },
    { label: 'Procurar ou anotar', visible: mesa, accelerator: ATALHO_LANCADOR, click: alternarLancador },
    { label: 'Atualizar agora', click: () => (atualizar(), atualizarMacro(), atualizarPaineis()) },
    { label: 'Painéis', visible: mesa && paineis.length > 0, submenu: itensPaineis() },
    { label: 'Terminal com o Claude', visible: mesa && Boolean(cfg.terminal), accelerator: ATALHO_TERMINAL, click: abrirTerminal },
    { label: 'Arquivos', visible: mesa, click: () => janela.abrirArquivos() },
    { label: 'Biblioteca', visible: mesa, accelerator: ATALHO_LIVROS, click: abrirLivros },
    { label: 'VS Code na divisão da tela', visible: mesa && estado.code, click: () => abrirCode() },
    { label: 'Console do R', visible: mesa && estado.r, accelerator: ATALHO_R, click: abrirConsoleR },
    { label: 'RStudio na divisão da tela', visible: mesa && estado.rstudio, click: () => abrirRStudio() },
    { label: 'Git', visible: mesa && estado.git, accelerator: ATALHO_GIT, click: abrirGit },
    { label: 'Foco', visible: mesa, click: () => telaFoco.alternar() },
    { label: 'Próximo plano de fundo', visible: mesa && listaFundos.length > 0, click: () => trocarFundo() },
    { label: 'Minimizar o painel', visible: mesa && !pref.minimizada, click: minimizar },
    { label: 'O que aparece na barra', visible: mesa, submenu: estado.barra.map((i) => ({ label: i.nome, type: 'checkbox', checked: i.mostra, click: () => virarItem(i.id) })) },
    { type: 'separator' },
    { label: 'Modo mesa (painel e barra)', type: 'checkbox', checked: mesa, click: () => trocarModo(!mesa) },
    {
      visible: !mesa,
      label: 'Fixar por cima das janelas',
      type: 'checkbox',
      checked: pref.porCima,
      click: (i) => {
        pref.porCima = i.checked;
        win.setAlwaysOnTop(i.checked);
        gravarPref();
      },
    },
    { label: 'Tela de abertura', visible: mesa, type: 'checkbox', checked: pref.abertura !== false, click: (i) => ((pref.abertura = i.checked), gravarPref()) },
    { label: 'Iniciar com o Windows', type: 'checkbox', checked: iniciaComWindows(), click: (i) => inicioComWindows(i.checked) },
    { label: 'Voltar ao canto', visible: !mesa, click: voltarAoCanto },
    { type: 'separator' },
    { label: 'Abrir o bot no Telegram', visible: Boolean(cfg.agenda.bot), click: () => shell.openExternal(cfg.agenda.bot) },
    { type: 'separator' },
    {
      label: 'Sair do Tyrell',
      click: () => {
        saindo = true;
        app.quit();
      },
    },
  ]);
}

// ---------- Início ----------

/** Uma versão antiga deste desktop disputa a mesma faixa do topo: os dois juntos, nunca. */
const antigoLigado = () => !TESTE && appbar.existe('Agenda: barra');

if (!TESTE && !app.requestSingleInstanceLock()) {
  app.quit();
} else if (antigoLigado()) {
  dialog.showErrorBox('Tyrell', 'Uma versão antiga deste desktop ainda está aberta. Feche-a pelo ícone da bandeja (Sair do widget) e abra o Tyrell de novo.');
  app.quit();
} else {
  app.on('second-instance', mostrar);
  app.on('window-all-closed', () => {
    if (TESTE) app.quit(); // fora dos testes, fica na bandeja
  });

  app.whenReady().then(async () => {
    nativeTheme.themeSource = TEMA === 'light' ? 'light' : 'dark';
    pref = { ...pref, ...lerJson('preferencias.json', {}) };
    estado = { ...estado, barra: itensDaBarra() };

    if (ENSAIO) {
      const dados = JSON.parse(fs.readFileSync(path.resolve(ARQ_DADOS), 'utf8'));
      estado = { ...estado, dados, desde: dados.agora, relogioFixo: dados.agora, tela: TELA, macro: arg('macro') ? JSON.parse(fs.readFileSync(path.resolve(arg('macro')), 'utf8')) : null };
    } else {
      const ultimo = TESTE ? null : lerJson('ultimo.json', null);
      if (ultimo) estado = { ...estado, dados: ultimo.dados, desde: ultimo.desde, offline: true };
      agenda.usarSessao(await lerSessao());
      if (!TESTE && !pref.inicioDefinido) {
        inicioComWindows(true);
        pref.inicioDefinido = true;
        gravarPref();
      }
    }

    if (MESA() && !TESTE) mudarFoco(contas.retomar(lerJson('foco.json', null), Date.now()));
    if (MESA() && !ENSAIO) estado = { ...estado, macro: lerJson('macro.json', null) };
    const programaR = acharR(cfg.r);
    if (cfg.r && !programaR) console.error('R: não achei o Rterm.exe na pasta do config.json');
    if (!TESTE) janela.limparGraficos();
    const programaGit = acharGit();
    gitPrincipal.configurar({ programa: programaGit, docs: (TESTE && arg('repos')) || pastaDosProjetos(), principal: cfg.terminal, ehDoGit: janela.ehDoGit, abrirArquivo });
    janela.configurar({ area: lugarDaJanela, icone: iconeJanela(), erguer: erguerMesa, terminal: cfg.terminal && { nome: 'Claude', pasta: cfg.terminal, comando: 'claude' }, r: programaR && { programa: programaR, pasta: cfg.terminal || app.getPath('documents') }, editar: abrirCode, abrirArquivo, livro: {
      achar: biblioteca.achar,
      letras: biblioteca.letras,
      ondeParou: biblioteca.ondeParou,
      guardarPagina: biblioteca.guardarPagina,
      escuro: () => pref.papelEscuro === true,
      trocarPapel() {
        pref.papelEscuro = pref.papelEscuro !== true;
        gravarPref();
        return pref.papelEscuro;
      },
    } });
    if (MESA()) biblioteca.configurar({ banco: (TESTE && arg('banco')) || arq('biblioteca.sqlite'), leituras: arq('leituras.json'), pastas: (TESTE && arg('livros')) || pastasDaBiblioteca(), abrirPdf, indexar: !TESTE || arg('indexar') === 'sim' });
    estado = { ...estado, code: fs.existsSync(CODE), r: Boolean(programaR), git: Boolean(programaGit), rstudio: externa.disponivel && fs.existsSync(RSTUDIO) };
    abrirAbertura();
    atualizarPaineis();
    interligado('paineis');
    atualizarRecentes();
    interligado('arquivos');
    criarJanela();
    if (ENSAIO) ['agenda', 'brasil'].forEach((m) => interligado(m));
    if (MESA()) {
      if (PASTA_FUNDOS) publicarFundos(fundos.guardadas(arq('fundos')));
      interligado('fundos');
      // Depois da primeira pintura: abrir o índice ocupa o processo por um instante.
      setTimeout(() => interligado('biblioteca', biblioteca.aquecer()), 600);
      setTimeout(atualizarFundos, TESTE ? 500 : 8_000); // depois de a tela estar pronta
      criarBarra();
      medir(); // a primeira medida da CPU é a referência da segunda
      setTimeout(publicarUso, 500);
      setInterval(publicarUso, 5_000);
    }
    if (FOTO && !ENSAIO) {
      atualizar();
      atualizarMacro();
    }
    if (!TESTE) {
      tray = new Tray(iconeBandeja());
      tray.setToolTip('Tyrell');
      tray.on('click', alternar);
      tray.on('right-click', () => tray.popUpContextMenu(menuBandeja()));
      atualizar();
      if (MESA()) {
        if (cfg.brasil) ligarMacro();
        setInterval(() => (atualizarPaineis(), atualizarRecentes(), atualizarFundos()), INTERVALO);
        atalhoLigado = globalShortcut.register(ATALHO, alternarPainel);
        if (cfg.terminal) globalShortcut.register(ATALHO_TERMINAL, abrirTerminal);
        globalShortcut.register(ATALHO_LIVROS, abrirLivros);
        if (estado.r && !globalShortcut.register(ATALHO_R, abrirConsoleR)) console.error('atalho ocupado por outro programa:', ATALHO_R);
        if (estado.git && !globalShortcut.register(ATALHO_GIT, abrirGit)) console.error('atalho ocupado por outro programa:', ATALHO_GIT);
        if (!globalShortcut.register(ATALHO_LANCADOR, alternarLancador)) console.error('atalho ocupado por outro programa:', ATALHO_LANCADOR);
        setTimeout(aquecerLancador, 5_000);
        setInterval(() => lancador.listarProgramas().then((l) => l.length && (programas = l)), 6 * HORA); // programa instalado depois
        // --abrir="Painel macro Brasil|Claude": reabre janelas depois de um reinício.
        const nomes = (arg('abrir') || '').split('|').filter(Boolean);
        if (nomes.length) setTimeout(() => nomes.forEach((n) => (n === 'Claude' ? abrirTerminal() : abrirPainel(paineis.findIndex((p) => p.nome === n)))), 1200);
        // Devolve o espaço do topo ao Windows antes de as janelas sumirem.
        app.on('before-quit', () => appbar.tirar(barra));
        app.on('will-quit', () => globalShortcut.unregisterAll());
      }
      // Só busca com a janela à mostra (a barra conta); ao reaparecer, busca na hora.
      setInterval(() => (MESA() || win.isVisible()) && atualizar(), INTERVALO);
      powerMonitor.on('resume', atualizar);
      powerMonitor.on('unlock-screen', atualizar);
    }
  });
}
