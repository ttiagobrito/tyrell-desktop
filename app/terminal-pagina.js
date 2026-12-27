// Terminal nas cores da agenda. Teclas como no Terminal do Windows: Ctrl+C copia
// se há seleção (senão interrompe), Ctrl+V cola, Ctrl e + ou - mudam a letra,
// Shift+Enter quebra a linha no Claude. O console do R usa a mesma página (?tipo=r).
'use strict';

const A = window.term;
const NO_R = new URLSearchParams(location.search).get('tipo') === 'r';
const t = new window.Terminal({
  allowProposedApi: true,
  cursorBlink: false,
  cursorStyle: 'bar',
  fontFamily: "'Cascadia Mono', 'Cascadia Code', Consolas, monospace",
  fontSize: 13,
  scrollback: 8000,
  linkHandler: { activate: (_e, url) => A.link(url) },
  theme: {
    background: '#0c0d11', foreground: '#f1e6d8', cursor: '#ff9d45', cursorAccent: '#0c0d11', selectionBackground: '#7a5433', selectionForeground: '#fff6ea',
    black: '#1b1c22', red: '#ff7a6b', green: '#5fd6a5', yellow: '#e0b04a', blue: '#6cbcf5', magenta: '#f07ab0', cyan: '#5fdcea', white: '#d8c8b4',
    brightBlack: '#94826f', brightRed: '#ff9d90', brightGreen: '#8ae6c0', brightYellow: '#ffc46b', brightBlue: '#9bd2fa', brightMagenta: '#f7a3ca', brightCyan: '#96ebf4', brightWhite: '#fff6ea',
  },
});
const ajuste = new window.FitAddon.FitAddon();
t.loadAddon(ajuste);
t.loadAddon(new window.Unicode11Addon.Unicode11Addon());
t.unicode.activeVersion = '11';
t.loadAddon(new window.WebLinksAddon.WebLinksAddon((_e, url) => A.link(url)));
t.open(document.getElementById('tela'));
try {
  const gl = new window.WebglAddon.WebglAddon();
  gl.onContextLoss(() => gl.dispose());
  t.loadAddon(gl);
} catch {
  // sem WebGL, o desenho comum dá conta
}

const colar = () => A.colar().then((texto) => texto && t.paste(texto));
const letra = (n) => {
  t.options.fontSize = Math.min(24, Math.max(8, n));
  ajuste.fit();
};
t.attachCustomKeyEventHandler((e) => {
  const tecla = e.key.toLowerCase();
  const ctrl = e.ctrlKey && !e.altKey && !e.metaKey;
  let feito = true;
  if (ctrl && tecla === 'c' && t.hasSelection()) {
    if (e.type === 'keydown') {
      A.copiar(t.getSelection());
      t.clearSelection();
    }
  } else if (ctrl && tecla === 'v') {
    if (e.type === 'keydown') colar();
  } else if (ctrl && (tecla === '=' || tecla === '+')) {
    if (e.type === 'keydown') letra(t.options.fontSize + 1);
  } else if (ctrl && tecla === '-') {
    if (e.type === 'keydown') letra(t.options.fontSize - 1);
  } else if (ctrl && tecla === '0') {
    if (e.type === 'keydown') letra(13);
  } else if (e.shiftKey && !ctrl && e.key === 'Enter' && !NO_R) {
    if (e.type === 'keydown') A.teclas('\x1b\r');
  } else feito = false;
  if (feito) e.preventDefault();
  return !feito;
});
// Botão direito: copia a seleção ou cola, como no Terminal do Windows.
document.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (t.hasSelection()) {
    A.copiar(t.getSelection());
    t.clearSelection();
  } else colar();
});

t.onData((d) => A.teclas(d));
t.onResize(({ cols, rows }) => A.tamanho(cols, rows));
A.aoReceber((d) => t.write(d));
A.aoLimpar(() => t.reset());
A.aoColar((texto) => t.paste(texto));
let espera = null;
new ResizeObserver(() => {
  clearTimeout(espera);
  espera = setTimeout(() => ajuste.fit(), 60);
}).observe(document.getElementById('tela'));
document.fonts.ready.then(() => {
  ajuste.fit();
  A.pronto(t.cols, t.rows);
  t.focus();
});
window.addEventListener('focus', () => t.focus());
window.agendaTerminal = t; // para os testes lerem a tela
