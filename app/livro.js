// Leitor de PDF: abre na página pedida, marca o que a busca achou e pula entre as
// páginas que têm a palavra. Só lê. O arquivo chega em pedaços, pela ponte, então
// livro grande não é carregado inteiro.
import * as pdfjs from './node_modules/pdfjs-dist/build/pdf.min.mjs';
import { EventBus, PDFLinkService, PDFViewer } from './node_modules/pdfjs-dist/web/pdf_viewer.mjs';

const A = window.livro;
const X = window.Achados;
const $ = (id) => document.getElementById(id);
const PDFJS = new URL('./node_modules/pdfjs-dist/', import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerPort = new Worker('./node_modules/pdfjs-dist/build/pdf.worker.min.mjs', { type: 'module' });

class Pedacos extends pdfjs.PDFDataRangeTransport {
  requestDataRange(inicio, fim) {
    A.ler(inicio, fim).then((b) => b && this.onDataRange(inicio, b));
  }
}

const eventos = new EventBus();
const ligacoes = new PDFLinkService({ eventBus: eventos, externalLinkTarget: 2 });
const visor = new PDFViewer({ container: $('folhas'), viewer: $('viewer'), eventBus: eventos, linkService: ligacoes, annotationMode: pdfjs.AnnotationMode.ENABLE });
ligacoes.setViewer(visor);

let doc = null;
/** Que letras trocadas este PDF usa, segundo o índice. null: não está nele, e cada página decide por si. */
let letras = null;
const daqui = (texto) => letras ?? X.sinais(texto, 1);
/** O que se procura agora: termos, páginas que têm, e a posição nessa lista. */
let procura = { termos: [], paginas: [], vez: 0 };

const avisar = (t) => ($('aviso').textContent = t);

// ---------- Destaque ----------

/** Texto de uma folha já desenhada, com o nó de cada pedaço, no formato que o achados.js espera. */
function textoDaFolha(camada) {
  const nos = [];
  let texto = '';
  const anda = document.createTreeWalker(camada, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = anda.nextNode(); n; n = anda.nextNode()) {
    if (n.nodeName === 'BR') texto += '\n';
    else if (n.nodeType === Node.TEXT_NODE) {
      nos.push([texto.length, n]);
      texto += n.data;
    }
  }
  return { texto, nos };
}

/** Marca as palavras nas folhas à mostra. Usa o realce do navegador: nada muda na página. */
function marcar() {
  const faixas = [];
  if (procura.termos.length) {
    for (const camada of document.querySelectorAll('.textLayer')) {
      const { texto, nos } = textoDaFolha(camada);
      const lugar = (i, fim) => {
        let a = 0;
        let b = nos.length - 1;
        while (a < b) {
          const m = (a + b + 1) >> 1;
          if (nos[m][0] < i || (!fim && nos[m][0] === i)) a = m;
          else b = m - 1;
        }
        return [nos[a][1], Math.min(i - nos[a][0], nos[a][1].length)];
      };
      for (const [ini, fim] of X.achar(texto, procura.termos, daqui(texto))) {
        const r = new Range();
        r.setStart(...lugar(ini, false));
        r.setEnd(...lugar(fim, true));
        faixas.push(r);
      }
    }
  }
  CSS.highlights.set('achado', new Highlight(...faixas));
  return faixas;
}

/** Depois de pular para uma folha, leva a primeira palavra marcada para dentro da vista. */
let esperando = null;
function mostrarAchado(numero) {
  const folha = document.querySelector(`.page[data-page-number="${numero}"]`);
  const faixa = folha && marcar().find((r) => folha.contains(r.startContainer));
  if (!faixa) return false;
  const r = faixa.getBoundingClientRect();
  const v = $('folhas').getBoundingClientRect();
  if (r.top < v.top + 30 || r.bottom > v.bottom - 30) $('folhas').scrollTop += r.top - v.top - v.height / 3;
  return true;
}
eventos.on('textlayerrendered', ({ pageNumber }) => {
  marcar();
  if (esperando === pageNumber && mostrarAchado(pageNumber)) esperando = null;
});

// ---------- Páginas ----------

function irPara(n, comAchado = false) {
  if (!doc) return;
  const p = Math.min(Math.max(1, Math.round(n) || 1), doc.numPages);
  esperando = comAchado ? p : null;
  visor.currentPageNumber = p;
  visor.scrollPageIntoView({ pageNumber: p });
  if (comAchado && mostrarAchado(p)) esperando = null;
}

eventos.on('pagechanging', ({ pageNumber }) => {
  if (document.activeElement !== $('pagina')) $('pagina').value = pageNumber;
  A.pagina(pageNumber);
  marcarCapitulo();
});

const LARGURA = 'page-width';
eventos.on('pagesinit', () => (visor.currentScaleValue = LARGURA));
const zoom = (passo) => visor.updateScale({ steps: passo });
new ResizeObserver(() => {
  // Janela mudou de largura: se a página estava ajustada, continua ajustada, e no mesmo lugar.
  if (doc && visor.currentScaleValue === LARGURA) {
    const p = visor.currentPageNumber;
    visor.currentScaleValue = LARGURA;
    visor.update();
    if (visor.currentPageNumber !== p) irPara(p);
  }
}).observe($('folhas'));

// ---------- Procura ----------

function contar() {
  const { termos, paginas, vez, lendo } = procura;
  $('conta').textContent = !termos.length ? '' : paginas.length ? `${vez + 1} de ${paginas.length}${lendo ? '…' : ''} pág.` : lendo ? 'procurando…' : 'nada';
  $('antes').disabled = $('depois').disabled = paginas.length < 1;
}

/** Lê o PDF página a página, para arquivo que não está no índice. As primeiras já valem enquanto o resto é lido. */
async function procurarAqui(minha, pular) {
  for (let n = 1; n <= doc.numPages && procura === minha; n++) {
    const t = await (await doc.getPage(n)).getTextContent();
    if (procura !== minha) return;
    const bruto = t.items.map((i) => (i.str || '') + (i.hasEOL ? '\n' : '')).join('');
    if (X.temTodos(bruto, minha.termos, daqui(bruto))) {
      minha.paginas.push(n);
      if (pular && minha.paginas.length === 1) irPara(n, true);
      contar();
    }
  }
  minha.lendo = false;
  if (procura === minha) contar();
}

/** `perto`: página de onde partir; sem ela, vai à primeira página achada a partir da atual. */
async function procurar(texto, perto = null) {
  const minha = { termos: X.termos(texto), paginas: [], vez: 0, lendo: true };
  procura = minha;
  marcar();
  contar();
  if (!minha.termos.length) return;
  const doIndice = await A.achar(texto);
  if (procura !== minha) return;
  if (!doIndice) return procurarAqui(minha, perto === null);
  minha.lendo = false;
  minha.paginas = doIndice;
  const daqui = perto ?? visor.currentPageNumber;
  minha.vez = Math.max(0, doIndice.findIndex((p) => p >= daqui));
  contar();
  if (perto === null && doIndice.length) irPara(doIndice[minha.vez], true);
}

function pular(passo) {
  const n = procura.paginas.length;
  if (!n) return;
  procura.vez = (procura.vez + passo + n) % n;
  contar();
  irPara(procura.paginas[procura.vez], true);
}

let digitando = null;
$('busca').addEventListener('input', () => {
  clearTimeout(digitando);
  digitando = setTimeout(() => procurar($('busca').value), 350);
});
$('antes').addEventListener('click', () => pular(-1));
$('depois').addEventListener('click', () => pular(1));

// ---------- Sumário ----------

/** [{ destino, pagina, botao }], na ordem do livro. A página só é calculada quando o sumário abre. */
let capitulos = null;
async function montarSumario() {
  capitulos = [];
  const itens = (await doc.getOutline()) || [];
  const por = (lista, nivel) => {
    for (const i of lista) {
      const titulo = i.title.replace(/\s+/g, ' ').trim();
      if (titulo && i.dest) {
        const botao = Object.assign(document.createElement('button'), { type: 'button', className: `n${nivel}` });
        botao.append(Object.assign(document.createElement('span'), { textContent: titulo }));
        botao.addEventListener('click', () => {
          esperando = null;
          ligacoes.goToDestination(i.dest);
          if (innerWidth <= 640) $('sumario').hidden = true;
        });
        capitulos.push({ destino: i.dest, botao, pagina: null });
      }
      if (nivel < 2) por(i.items || [], nivel + 1);
    }
  };
  por(itens, 0);
  if (!capitulos.length) return $('sumario').replaceChildren(Object.assign(document.createElement('p'), { textContent: 'Este PDF não traz sumário. Use a busca ou o número da página.' }));
  $('sumario').replaceChildren(...capitulos.map((c) => c.botao));
  for (const c of capitulos) {
    try {
      const d = typeof c.destino === 'string' ? await doc.getDestination(c.destino) : c.destino;
      c.pagina = typeof d?.[0] === 'number' ? d[0] + 1 : (await doc.getPageIndex(d[0])) + 1;
      c.botao.title = `pág. ${c.pagina} · ${c.botao.textContent.slice(0, 200)}`;
    } catch {
      // item do sumário que aponta para lugar nenhum
    }
  }
  marcarCapitulo();
}
function marcarCapitulo() {
  if (!capitulos || $('sumario').hidden) return;
  const p = visor.currentPageNumber;
  // O que começa mais perto, antes desta página; empate, o mais específico. Sumário fora de ordem não engana.
  const atual = capitulos.filter((c) => c.pagina && c.pagina <= p).reduce((a, c) => (!a || c.pagina >= a.pagina ? c : a), null);
  for (const c of capitulos) c.botao.setAttribute('aria-current', String(c === atual));
  atual?.botao.scrollIntoView({ block: 'nearest' });
}
async function verSumario() {
  const s = $('sumario');
  s.hidden = !s.hidden;
  if (s.hidden || !doc) return;
  if (!capitulos) await montarSumario();
  marcarCapitulo();
}

// ---------- Botões e teclas ----------

$('pagina').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    irPara(Number($('pagina').value.replace(/\D/g, '')) || visor.currentPageNumber);
    $('folhas').focus();
  }
});
$('pagina').addEventListener('focus', (e) => e.target.select());
$('pagina').addEventListener('blur', () => ($('pagina').value = visor.currentPageNumber || 1));
$('menos').addEventListener('click', () => zoom(-1));
$('mais').addEventListener('click', () => zoom(1));
$('largura').addEventListener('click', () => (visor.currentScaleValue = LARGURA));

document.addEventListener('keydown', (e) => {
  const naBusca = document.activeElement === $('busca');
  if (e.ctrlKey && !e.altKey) {
    const t = { f: () => ($('busca').focus(), $('busca').select()), '=': () => zoom(1), '+': () => zoom(1), '-': () => zoom(-1), 0: () => (visor.currentScaleValue = LARGURA), Home: () => irPara(1), End: () => irPara(doc?.numPages) }[e.key];
    if (!t) return;
    e.preventDefault();
    return t();
  }
  if (e.key === 'F3' || (naBusca && e.key === 'Enter')) {
    e.preventDefault();
    // Enter antes de a espera acabar: procura já.
    if (naBusca && digitando) {
      clearTimeout(digitando);
      digitando = null;
      if (JSON.stringify(X.termos($('busca').value)) !== JSON.stringify(procura.termos)) return void procurar($('busca').value);
    }
    return pular(e.shiftKey ? -1 : 1);
  }
  if (naBusca && e.key === 'Escape') {
    $('busca').value = '';
    procurar('');
    $('folhas').focus();
  }
});
$('folhas').addEventListener(
  'wheel',
  (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    zoom(e.deltaY < 0 ? 1 : -1);
  },
  { passive: false },
);

// ---------- Início ----------

const papel = (escuro) => document.body.classList.toggle('escuro', escuro);
A.aoPedir((oQue, v) => {
  if (oQue === 'sumario') verSumario();
  else if (oQue === 'papel') papel(v);
  else if (oQue === 'ir') {
    if (v.busca) {
      $('busca').value = v.busca;
      procurar(v.busca, v.pagina || 1);
    }
    if (v.pagina) irPara(v.pagina, Boolean(v.busca));
  }
});

const inicio = await A.inicio();
try {
  if (!inicio || inicio.erro) throw new Error(inicio?.erro || 'sem arquivo');
  papel(inicio.escuro);
  letras = inicio.letras;
  avisar('Abrindo…');
  const pedido = pdfjs.getDocument({
    range: new Pedacos(inicio.tamanho, null),
    length: inicio.tamanho,
    rangeChunkSize: 262_144,
    disableAutoFetch: true,
    disableStream: true,
    cMapUrl: `${PDFJS}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${PDFJS}standard_fonts/`,
    wasmUrl: `${PDFJS}wasm/`,
    iccUrl: `${PDFJS}iccs/`,
    enableXfa: false,
  });
  pedido.onPassword = () => {
    avisar('Este PDF pede senha. Use "abrir fora".');
    pedido.destroy();
  };
  doc = await pedido.promise;
  $('total').textContent = `/ ${doc.numPages}`;
  ligacoes.setDocument(doc, null);
  visor.setDocument(doc);
  await visor.firstPagePromise;
  avisar('');
  if (inicio.busca) {
    $('busca').value = inicio.busca;
    procurar(inicio.busca, inicio.pagina || 1);
  }
  irPara(inicio.pagina || 1, Boolean(inicio.busca));
  $('pagina').value = visor.currentPageNumber;
  $('folhas').focus();
  document.body.dataset.pronto = 'sim';
} catch (e) {
  if (!$('aviso').textContent.includes('senha')) avisar(`Não consegui abrir este PDF (${e.message}). Tente "abrir fora".`);
  document.body.dataset.pronto = 'erro';
}
