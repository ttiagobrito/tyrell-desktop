// Onde cada tipo de arquivo abre. Programa nunca é executado daqui; um .R só roda pelo botão da janela Arquivos.
'use strict';

const path = require('node:path');

const em = (lista) => new Set(lista.split(' ').map((e) => `.${e}`));
const LEITOR = em('md markdown');
const LIVRO = em('pdf');
const JANELA = em('html htm png jpg jpeg gif webp svg bmp');
const EDITOR = em('r rmd qmd py ipynb tex bib cls sty csv tsv json jsonl yml yaml toml xml txt log do ado mod m jl js mjs cjs ts css scss sql sh ps1 ini cfg conf gitignore');
/** Executam algo com um clique duplo: só "mostrar no Explorador". */
const PERIGO = em('exe bat cmd com scr msi msix appx appinstaller vbs vbe jse wsf wsh hta reg lnk url pif cpl jar application gadget msc inf scf chm iso img vhd vhdx');

/** 'leitor' | 'livro' | 'janela' | 'editor' | 'nada' | 'programa' */
function tipoDe(arquivo) {
  const nome = path.basename(arquivo).toLowerCase().replace(/[. ]+$/, '');
  const ext = nome.startsWith('.') && !nome.slice(1).includes('.') ? nome : path.extname(nome);
  if (PERIGO.has(ext)) return 'nada';
  if (LEITOR.has(ext)) return 'leitor';
  if (LIVRO.has(ext)) return 'livro';
  if (JANELA.has(ext)) return 'janela';
  if (EDITOR.has(ext)) return 'editor';
  return ext ? 'programa' : 'editor';
}

module.exports = { tipoDe };
