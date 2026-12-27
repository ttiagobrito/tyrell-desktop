// Lê o config.json da raiz do Tyrell (modelo em config.exemplo.json). Tudo é
// opcional: sem um item, a parte que depende dele não aparece ou usa o padrão.
// Nos caminhos, ~ vale a pasta do usuário.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const texto = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const lista = (v) => (Array.isArray(v) ? v : []);
const objeto = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

/** Nunca falha. `erro` diz por que o arquivo não valeu, sem mostrar o conteúdo dele. */
function lerConfig(arquivo, casa = os.homedir()) {
  let c = {};
  let erro = null;
  try {
    c = objeto(JSON.parse(fs.readFileSync(arquivo, 'utf8').replace(/^\uFEFF/, '')));
  } catch (e) {
    if (e.code !== 'ENOENT') erro = 'O config.json não é um JSON válido.';
  }
  const pasta = (v) => texto(v)?.replace(/^~(?=[\\/]|$)/, () => casa) ?? null;
  const pastas = (v) => lista(v).map(pasta).filter(Boolean);
  const bib = objeto(c.biblioteca);
  return {
    agenda: { url: (texto(c.agenda?.url) || '').replace(/\/+$/, '') || null, chave: texto(c.agenda?.chave), bot: texto(c.agenda?.bot) },
    atalhos: pasta(c.atalhos),
    acentos: objeto(c.acentos),
    terminal: pasta(c.terminal),
    fundos: pasta(c.fundos),
    ajustesFundos: objeto(c.ajustesFundos),
    r: pasta(c.r),
    brasil: c.brasil === true,
    temaPaineis: pasta(c.temaPaineis),
    /** Cada lugar é um caminho, ou { nome, caminho }. */
    lugares: lista(c.lugares)
      .map((l) => ({ caminho: pasta(typeof l === 'string' ? l : l?.caminho), nome: texto(l?.nome) }))
      .filter((l) => l.caminho)
      .map((l) => ({ nome: l.nome || path.win32.basename(l.caminho) || l.caminho, caminho: l.caminho })),
    biblioteca: { entram: pastas(bib.entram), fora: pastas(bib.fora), minimo: Number.isInteger(bib.minimo) ? bib.minimo : undefined },
    foraDoLancador: pastas(c.foraDoLancador),
    erro,
  };
}

module.exports = { lerConfig };
