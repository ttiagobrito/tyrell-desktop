// Planos de fundo: lê uma pasta de imagens (`fundos` no config.json), adapta cada
// uma ao tamanho da tela e guarda pronta, para a troca ser imediata. Os arquivos
// da pasta nunca são alterados.
//
// Imagem deitada cobre a tela. Imagem em pé (de celular) fica em tamanho real e
// o resto é completado: com a própria cor da beirada, se ela for lisa, ou com a
// imagem espelhada. Casos à parte ficam em `ajustesFundos`, no config.json, pelo nome:
//   girar: 90 | 180 | 270 (sentido horário)   modo: 'cobrir' | 'cor' | 'espelho'
//   x: 0 a 1 (0 = encosta na esquerda), ou 'painel' (encosta no painel da agenda)
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const VERSAO = 2;
const ACEITA = /\.(jpe?g|png)$/i;
/** Menor que isto fica feia na tela toda. */
const MENOR_LADO = 400;

// ---------- Contas sobre os pixels (BGRA, 4 bytes) ----------

/** Gira no sentido horário. */
function girar({ px, w, h }, graus) {
  if (!graus) return { px, w, h };
  const deitar = graus === 90 || graus === 270;
  const [W, H] = deitar ? [h, w] : [w, h];
  const de = new Uint32Array(px.buffer, px.byteOffset, w * h);
  const para = new Uint32Array(W * H);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [nx, ny] = graus === 90 ? [h - 1 - y, x] : graus === 270 ? [y, w - 1 - x] : [w - 1 - x, h - 1 - y];
      para[ny * W + nx] = de[y * w + x];
    }
  }
  return { px: Buffer.from(para.buffer), w: W, h: H };
}

/** Média e desvio de uma coluna de 4 pixels de largura. */
function beirada({ px, w, h }, x0) {
  const soma = [0, 0, 0];
  let quad = 0;
  let n = 0;
  for (let y = 0; y < h; y++) {
    for (let x = x0; x < x0 + 4; x++) {
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) soma[c] += px[i + c];
      const cinza = (px[i] + px[i + 1] + px[i + 2]) / 3;
      quad += cinza * cinza;
      n++;
    }
  }
  const media = soma.map((s) => s / n);
  const m = (media[0] + media[1] + media[2]) / 3;
  return { media, desvio: Math.sqrt(Math.max(0, quad / n - m * m)) };
}

/** Cor do meio (mediana) de uma beirada: um objeto que encosta nela não puxa a cor. */
function corDaBeirada({ px, w, h }, x0) {
  return [0, 1, 2].map((c) => {
    const v = [];
    for (let y = 0; y < h; y++) for (let x = x0; x < x0 + 4; x++) v.push(px[(y * w + x) * 4 + c]);
    return v.sort((a, b) => a - b)[v.length >> 1];
  });
}

/** As duas beiradas são lisas e parecidas: dá para continuar só com a cor. */
function beiradaLisa(img) {
  const a = beirada(img, 0);
  const b = beirada(img, img.w - 4);
  return a.desvio < 10 && b.desvio < 10 && a.media.every((v, i) => Math.abs(v - b.media[i]) < 14);
}

/** Põe a imagem (já na altura da tela) em `x0` e completa a largura `W`. */
function completar({ px, w, h }, W, x0, modo) {
  const de = new Uint32Array(px.buffer, px.byteOffset, w * h);
  const para = new Uint32Array(W * h);
  if (modo === 'espelho') {
    for (let x = 0; x < W; x++) {
      const p = (((x - x0) % (2 * w)) + 2 * w) % (2 * w);
      const sx = p < w ? p : 2 * w - 1 - p;
      for (let y = 0; y < h; y++) para[y * W + x] = de[y * w + sx];
    }
    return Buffer.from(para.buffer);
  }
  // Cor: cada lado segue com a da sua beirada, com uma passagem para não marcar a emenda.
  const cores = [corDaBeirada({ px, w, h }, 0), corDaBeirada({ px, w, h }, w - 4)];
  const saida = Buffer.from(para.buffer);
  const passa = Math.min(96, w >> 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const sx = x - x0;
      const peso = sx < 0 || sx >= w ? 0 : Math.min(1, Math.min(sx, w - 1 - sx) / passa);
      const j = (y * w + Math.max(0, Math.min(w - 1, sx))) * 4;
      const cor = cores[sx < w / 2 ? 0 : 1];
      for (let c = 0; c < 3; c++) saida[i + c] = Math.round(cor[c] * (1 - peso) + px[j + c] * peso);
      saida[i + 3] = 255;
    }
  }
  return saida;
}

/** Onde e como a imagem entra na tela: { modo, w, h, x0, y0 } depois de redimensionada. */
function encaixe({ w, h, lisa }, tela, ajuste = {}) {
  const modo = ajuste.modo || (w / h >= 1.2 ? 'cobrir' : lisa ? 'cor' : 'espelho');
  if (modo === 'cobrir') {
    const e = Math.max(tela.w / w, tela.h / h);
    const r = { modo, w: Math.max(tela.w, Math.round(w * e)), h: Math.max(tela.h, Math.round(h * e)) };
    const x = typeof ajuste.x === 'number' ? ajuste.x : 0.5;
    return { ...r, x0: Math.round((r.w - tela.w) * x), y0: Math.round((r.h - tela.h) / 2) };
  }
  const nw = Math.round((w * tela.h) / h);
  const livre = tela.w - tela.painel;
  // No meio do que sobra ao lado do painel, que é o que se vê.
  const x0 = ajuste.x === 'painel' ? tela.painel : typeof ajuste.x === 'number' ? Math.round((tela.w - nw) * ajuste.x) : Math.round(tela.painel + (livre - nw) / 2);
  return { modo, w: nw, h: tela.h, x0, y0: 0 };
}

// ---------- Pasta e arquivos prontos ----------

/** Imagens da pasta, em ordem natural de nome: [{ nome, arquivo, chave }]. */
function listar(pasta, tela, ajustes = {}) {
  let nomes;
  try {
    nomes = fs.readdirSync(pasta).filter((n) => ACEITA.test(n));
  } catch {
    return [];
  }
  return nomes
    .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }))
    .map((nome) => {
      const arquivo = path.join(pasta, nome);
      const s = fs.statSync(arquivo);
      const ajuste = ajustes[nome] || {};
      const chave = createHash('sha256').update(JSON.stringify([VERSAO, nome, s.size, Math.round(s.mtimeMs), tela, ajuste])).digest('hex').slice(0, 20);
      return { nome, arquivo, ajuste, chave };
    });
}

const miniatura = (arquivo) => arquivo.replace(/\.png$/, '.mini.jpg');

/** Adapta uma imagem e grava em `destino`. Devolve false se ela não serve. */
function preparar(fundo, tela, destino, nativeImage) {
  const original = nativeImage.createFromPath(fundo.arquivo);
  const t = original.getSize();
  if (original.isEmpty() || Math.min(t.width, t.height) < MENOR_LADO) return false;
  let img = girar({ px: original.toBitmap(), w: t.width, h: t.height }, fundo.ajuste.girar);
  const e = encaixe({ ...img, lisa: beiradaLisa(img) }, tela, fundo.ajuste);
  const nova = nativeImage.createFromBitmap(img.px, { width: img.w, height: img.h }).resize({ width: e.w, height: e.h, quality: 'best' });
  let pronta;
  if (e.modo === 'cobrir') {
    pronta = nova.crop({ x: e.x0, y: e.y0, width: tela.w, height: tela.h });
  } else {
    img = { px: nova.toBitmap(), w: e.w, h: e.h };
    pronta = nativeImage.createFromBitmap(completar(img, tela.w, e.x0, e.modo), { width: tela.w, height: tela.h });
  }
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.writeFileSync(miniatura(destino), pronta.resize({ width: 200, quality: 'good' }).toJPEG(82));
  // Grava ao lado e troca: uma queda no meio não deixa arquivo pela metade.
  fs.writeFileSync(`${destino}.tmp`, pronta.toPNG());
  fs.renameSync(`${destino}.tmp`, destino);
  return true;
}

/** As adaptadas da última vez, para o botão já funcionar na partida. */
function guardadas(prontos) {
  try {
    const l = JSON.parse(fs.readFileSync(path.join(prontos, 'indice.json'), 'utf8'));
    return l.map(({ nome, chave }) => ({ nome, chave, arquivo: path.join(prontos, `${chave}.png`) })).filter((f) => fs.existsSync(f.arquivo));
  } catch {
    return [];
  }
}

/** Pequenas demais ou estragadas. A chave muda se o arquivo mudar, e aí ele tem outra chance. */
const recusadas = new Set();

/**
 * Adapta o que falta, uma imagem por vez, com uma pausa entre elas para a tela
 * não travar. Pasta vazia ou apagada: continuam valendo as já adaptadas.
 */
async function atualizar({ pasta, prontos, tela, nativeImage, ajustes = {}, pausa = 400 }) {
  const lista = listar(pasta, tela, ajustes);
  if (!lista.length) return guardadas(prontos);
  const r = [];
  for (const f of lista) {
    const arquivo = path.join(prontos, `${f.chave}.png`);
    if (recusadas.has(f.chave)) continue;
    if (!fs.existsSync(arquivo)) {
      let serve = false;
      try {
        serve = preparar(f, tela, arquivo, nativeImage);
      } catch (e) {
        console.error('fundo:', f.nome, e.message);
      }
      if (!serve) {
        recusadas.add(f.chave);
        continue;
      }
      await new Promise((ok) => setTimeout(ok, pausa));
    }
    r.push({ nome: f.nome, chave: f.chave, arquivo });
  }
  if (r.length) fs.writeFileSync(path.join(prontos, 'indice.json'), JSON.stringify(r.map(({ nome, chave }) => ({ nome, chave }))));
  return r;
}

/** A que vem depois de `nome`; no fim da lista, volta ao começo. */
const proxima = (lista, nome) => lista[(lista.findIndex((f) => f.nome === nome) + 1) % lista.length];

// ---------- Windows ----------

/** Tamanho da tela principal em pixels de verdade. */
function tamanhoDaTela() {
  const f = require('koffi').load('user32.dll').func('int __stdcall GetSystemMetrics(int qual)');
  return { w: f(0), h: f(1) };
}

let aplicarNoWindows = null;
let pedido = null;
let fila = Promise.resolve(true);
/**
 * Troca o plano de fundo fora da linha principal: o Windows avisa todos os
 * programas e pode demorar. Em cliques seguidos, uma troca por vez, e só a última
 * da espera acontece.
 */
function aplicar(arquivo) {
  pedido = arquivo;
  fila = fila.catch(() => {}).then(() => (pedido === arquivo ? chamarWindows(arquivo) : true));
  return fila;
}
function chamarWindows(arquivo) {
  if (!aplicarNoWindows) {
    const f = require('koffi').load('user32.dll').func('bool __stdcall SystemParametersInfoW(uint32 acao, uint32 p, str16 arquivo, uint32 como)');
    aplicarNoWindows = (a) => new Promise((ok, erro) => f.async(20, 0, a, 3, (e, r) => (e ? erro(e) : ok(r))));
  }
  return aplicarNoWindows(arquivo);
}

module.exports = { aplicar, atualizar, beiradaLisa, completar, encaixe, girar, guardadas, listar, miniatura, preparar, proxima, tamanhoDaTela };
