// Barra do topo como "appbar" do Windows: a área de trabalho encolhe e janela
// maximizada fica abaixo da barra. Também manda o painel para trás das outras
// janelas. É a única parte que chama o Windows direto (koffi); se a biblioteca
// não carregar, as funções não fazem nada e a barra só flutua por cima.
'use strict';

let api = null;
try {
  const koffi = require('koffi');
  const shell32 = koffi.load('shell32.dll');
  const user32 = koffi.load('user32.dll');
  koffi.struct('RECT', { left: 'int32', top: 'int32', right: 'int32', bottom: 'int32' });
  const DADOS = koffi.struct('APPBARDATA', { cbSize: 'uint32', hWnd: 'uint64', uCallbackMessage: 'uint32', uEdge: 'uint32', rc: 'RECT', lParam: 'int64' });
  api = {
    tamanho: koffi.sizeof(DADOS),
    mensagem: shell32.func('uintptr_t __stdcall SHAppBarMessage(uint32 msg, _Inout_ APPBARDATA *dados)'),
    posicao: user32.func('bool __stdcall SetWindowPos(uint64 hWnd, int64 depois, int x, int y, int cx, int cy, uint32 flags)'),
    metrica: user32.func('int __stdcall GetSystemMetrics(int qual)'),
    procurar: user32.func('uint64 __stdcall FindWindowW(str16 classe, str16 titulo)'),
    mensagemDe: user32.func('uint32 __stdcall RegisterWindowMessageW(str16 nome)'),
  };
} catch (e) {
  module.exports.erro = String(e.message || e);
}

const NOVA = 0;
const TIRAR = 1;
const CONSULTAR = 2;
const FIXAR = 3;
const TOPO = 1;
/** Mensagem que o Windows manda à barra: 1 = reposicione, 2 = tela cheia entrou (lParam 1) ou saiu (0). */
const AVISO = 0x8000 + 77;

const hwnd = (win) => win.getNativeWindowHandle().readBigUInt64LE(0);
const dados = (win, rc = { left: 0, top: 0, right: 0, bottom: 0 }) => ({ cbSize: api.tamanho, hWnd: hwnd(win), uCallbackMessage: AVISO, uEdge: TOPO, rc, lParam: 0 });

/** Reserva uma faixa de `altura` pixels físicos no topo da tela principal e põe a janela nela. */
function fixar(win, altura) {
  if (!api) return false;
  const d = dados(win, { left: 0, top: 0, right: api.metrica(0), bottom: altura });
  api.mensagem(CONSULTAR, d);
  d.rc.bottom = d.rc.top + altura;
  api.mensagem(FIXAR, d);
  posicionar(win, d.rc);
  return d.rc;
}

/** O Windows empurra a própria barra quando a área de trabalho encolhe: esta a devolve ao lugar. */
function posicionar(win, rc) {
  // HWND_TOPMOST = -1; SWP_NOACTIVATE | SWP_NOSENDCHANGING. Sem a segunda, o
  // Windows impõe a altura mínima de janela (39) e a barra cobre o que está abaixo.
  if (api) api.posicao(hwnd(win), -1, rc.left, rc.top, rc.right - rc.left, rc.bottom - rc.top, 0x10 | 0x400);
}

/** Logo atrás de `frente`, sem tirar o foco de ninguém: traz o grupo junto com a janela clicada. */
function logoAtras(win, frente) {
  return api ? api.posicao(hwnd(win), hwnd(frente), 0, 0, 0, 0, 0x1 | 0x2 | 0x10) : false;
}

/** Número da mensagem que o Explorer manda quando reinicia (a reserva se perde e precisa ser refeita). */
const avisoExplorer = () => (api ? api.mensagemDe('TaskbarCreated') : null);

/** Há uma janela com este título? */
const existe = (titulo) => (api ? Number(api.procurar(null, titulo)) !== 0 : false);

function registrar(win) {
  return api ? Number(api.mensagem(NOVA, dados(win))) !== 0 : false;
}

function tirar(win) {
  if (api && !win.isDestroyed()) api.mensagem(TIRAR, dados(win));
}

/** Para trás de todas as janelas, sem tirar o foco de ninguém. */
function paraTras(win) {
  // HWND_BOTTOM = 1; SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE
  return api ? api.posicao(hwnd(win), 1, 0, 0, 0, 0, 0x1 | 0x2 | 0x10) : false;
}

Object.assign(module.exports, { disponivel: Boolean(api), AVISO, avisoExplorer, existe, registrar, fixar, posicionar, tirar, paraTras, logoAtras });
