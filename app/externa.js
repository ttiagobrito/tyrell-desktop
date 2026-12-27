// Janela de outro programa (o VS Code) dentro da divisão da tela. Ela continua
// sendo do programa: aqui só se acha, posiciona, traz para a frente e acompanha.
// Nunca é fechada daqui. Se o koffi não carregar, nada é encontrado.
'use strict';

const { screen } = require('electron');

let W = null;
try {
  const koffi = require('koffi');
  const u = koffi.load('user32.dll');
  const k = koffi.load('kernel32.dll');
  const d = koffi.load('dwmapi.dll');
  koffi.struct('RETANGULO', { esq: 'int32', topo: 'int32', dir: 'int32', base: 'int32' });
  W = {
    primeira: u.func('uint64 __stdcall GetTopWindow(uint64 h)'),
    vizinha: u.func('uint64 __stdcall GetWindow(uint64 h, uint32 qual)'),
    existe: u.func('bool __stdcall IsWindow(uint64 h)'),
    visivel: u.func('bool __stdcall IsWindowVisible(uint64 h)'),
    minimizada: u.func('bool __stdcall IsIconic(uint64 h)'),
    maximizada: u.func('bool __stdcall IsZoomed(uint64 h)'),
    frente: u.func('uint64 __stdcall GetForegroundWindow()'),
    focar: u.func('bool __stdcall SetForegroundWindow(uint64 h)'),
    mostrar: u.func('bool __stdcall ShowWindowAsync(uint64 h, int como)'),
    posicao: u.func('bool __stdcall SetWindowPos(uint64 h, int64 depois, int x, int y, int cx, int cy, uint32 flags)'),
    retangulo: u.func('bool __stdcall GetWindowRect(uint64 h, _Out_ RETANGULO *r)'),
    dono: u.func('uint32 __stdcall GetWindowThreadProcessId(uint64 h, _Out_ uint32 *pid)'),
    titulo: u.func('int __stdcall GetWindowTextW(uint64 h, _Out_ uint16 *texto, int max)'),
    moldura: d.func('int32 __stdcall DwmGetWindowAttribute(uint64 h, uint32 qual, _Out_ RETANGULO *r, uint32 bytes)'),
    abrirProcesso: k.func('uint64 __stdcall OpenProcess(uint32 acesso, bool herda, uint32 pid)'),
    programa: k.func('bool __stdcall QueryFullProcessImageNameW(uint64 p, uint32 flags, _Out_ uint16 *nome, _Inout_ uint32 *tam)'),
    fechar: k.func('bool __stdcall CloseHandle(uint64 p)'),
  };
} catch (e) {
  module.exports.erro = String(e.message || e);
}

const num = (v) => BigInt(v);
const textoDe = (buf, n) => Buffer.from(buf.buffer, 0, n * 2).toString('utf16le');

function tituloDe(h) {
  const b = new Uint16Array(400);
  return textoDe(b, W.titulo(h, b, 400));
}
function programaDe(pid) {
  const p = W.abrirProcesso(0x1000, false, pid); // só consulta
  if (!num(p)) return '';
  try {
    const b = new Uint16Array(1024);
    const t = [1024];
    return W.programa(p, 0, b, t) ? textoDe(b, t[0]) : '';
  } finally {
    W.fechar(p);
  }
}

/** Janelas à vista (ou minimizadas) de um programa, da frente para trás: [{ h, pid, titulo }]. */
function procurar(exe) {
  if (!W) return [];
  const alvo = exe.toLowerCase();
  const doPrograma = new Map();
  const r = [];
  let h = W.primeira(0);
  for (let i = 0; num(h) && i < 5000; i++, h = W.vizinha(h, 2)) {
    if (!W.visivel(h) || num(W.vizinha(h, 4))) continue; // invisível, ou caixa de diálogo de outra
    const pid = [0];
    W.dono(h, pid);
    if (!doPrograma.has(pid[0])) doPrograma.set(pid[0], programaDe(pid[0]).toLowerCase() === alvo);
    if (!doPrograma.get(pid[0])) continue;
    const titulo = tituloDe(h);
    if (titulo) r.push({ h, pid: pid[0], titulo });
  }
  return r;
}

const SEM_BORDA = { esq: 0, topo: 0, dir: 0, base: 0 };
/** Borda transparente que o Windows soma à janela. Medida impossível (janela animando) vira zero. */
function borda(h) {
  const fora = {};
  const dentro = {};
  if (!W.retangulo(h, fora) || W.moldura(h, 9, dentro, 16) !== 0) return SEM_BORDA;
  const m = { esq: dentro.esq - fora.esq, topo: dentro.topo - fora.topo, dir: fora.dir - dentro.dir, base: fora.base - dentro.base };
  return Object.values(m).some((v) => v < 0 || v > 30) ? SEM_BORDA : m;
}

/** Veste a janela com os métodos que a divisão usa nas janelas da agenda. */
function vestir({ h }) {
  const alca = Buffer.alloc(8);
  alca.writeBigUInt64LE(num(h));
  return {
    tipo: 'externa',
    h: num(h),
    getNativeWindowHandle: () => alca,
    getTitle: () => tituloDe(h),
    isDestroyed: () => !W.existe(h) || !W.visivel(h),
    isVisible: () => W.visivel(h),
    isMinimized: () => W.minimizada(h),
    isMaximized: () => W.maximizada(h),
    isAlwaysOnTop: () => false,
    unmaximize: () => W.mostrar(h, 9),
    restore: () => W.mostrar(h, 9),
    show: () => W.posicao(h, 0, 0, 0, 0, 0, 0x1 | 0x2 | 0x10),
    focus: () => W.focar(h),
    setBounds(b) {
      const r = screen.dipToScreenRect(null, b);
      const m = borda(h);
      // SWP_NOZORDER | SWP_NOACTIVATE | SWP_ASYNCWINDOWPOS
      W.posicao(h, 0, r.x - m.esq, r.y - m.topo, r.width + m.esq + m.dir, r.height + m.topo + m.base, 0x4 | 0x10 | 0x4000);
    },
    /** Parte visível, em pixels da tela (para os testes). */
    medir() {
      const r = {};
      W.moldura(h, 9, r, 16);
      return { x: r.esq, y: r.topo, width: r.dir - r.esq, height: r.base - r.topo };
    },
  };
}

/** Avisa quando a janela muda de situação, ganha o foco ou some. Para sozinha quando some. */
function vigiar(win, { mudou, focou, sumiu }, cada = 400) {
  let antes = '';
  let comFoco = num(W.frente()) === win.h;
  const id = setInterval(() => {
    if (win.isDestroyed()) {
      clearInterval(id);
      sumiu();
      return;
    }
    const agora = `${win.isMinimized()}${win.isMaximized()}`;
    if (antes && agora !== antes) mudou();
    antes = agora;
    const foco = num(W.frente()) === win.h;
    if (foco && !comFoco) focou();
    comFoco = foco;
  }, cada);
}

Object.assign(module.exports, { disponivel: Boolean(W), procurar, vestir, vigiar });
