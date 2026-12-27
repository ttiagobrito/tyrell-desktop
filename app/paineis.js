// Os painéis: lê a pasta de atalhos (`atalhos` no config.json) e
// devolve um botão por atalho. Pôr, tirar ou renomear um atalho lá muda o
// painel sozinho. Atalho cujo alvo sumiu não aparece.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ACEITA = new Set(['.lnk', '.url', '.html', '.pdf']);

/**
 * 'painel_mensal.html - Atalho.lnk' → 'Painel mensal'. `acentos` (config.json)
 * troca palavras de nome de arquivo sem acento: { relatorio: 'relatório' }.
 */
function nomeDe(arquivo, acentos = {}) {
  const limpo = arquivo
    .replace(/\.(lnk|url|html|pdf)$/i, '')
    .replace(/\s*-\s*(atalho|shortcut)(\s*\(\d+\))?$/i, '')
    .replace(/\.(html?|pdf|xlsx?)$/i, '')
    .replace(/_/g, ' ')
    .replace(/[a-z]+/gi, (p) => {
      const c = Object.hasOwn(acentos, p.toLowerCase()) && acentos[p.toLowerCase()];
      return typeof c !== 'string' || !c ? p : p[0] === p[0].toUpperCase() ? c[0].toUpperCase() + c.slice(1) : c;
    })
    .trim();
  return limpo ? limpo[0].toUpperCase() + limpo.slice(1) : arquivo;
}

/**
 * Página que se atualiza sozinha e parou: devolve a data da última vez boa.
 * Os projetos gravam '2026-12-18 20:09' em logs/ultima_atualizacao_ok.txt, ao
 * lado da pasta relatorio/. Todos fecham o mês, então 35 dias já é atraso.
 */
function paradaDesde(alvo, agoraMs) {
  try {
    const t = fs.readFileSync(path.join(path.dirname(alvo), '..', 'logs', 'ultima_atualizacao_ok.txt'), 'utf8');
    const m = /(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})/.exec(t);
    return m && agoraMs - Date.parse(`${m[1]}T${m[2]}:00`) > 35 * 86_400_000 ? m[1] : null;
  } catch {
    return null; // página sem atualização automática
  }
}

/** [{ nome, arquivo, alvo }] em ordem alfabética. `alvoDe` lê o alvo de um .lnk e pode falhar. */
function listar(pasta, alvoDe, acentos = {}) {
  if (!pasta) return [];
  let nomes;
  try {
    nomes = fs.readdirSync(pasta);
  } catch {
    return [];
  }
  return nomes
    .filter((n) => ACEITA.has(path.extname(n).toLowerCase()))
    .map((n) => {
      const arquivo = path.join(pasta, n);
      if (path.extname(n).toLowerCase() !== '.lnk') return { nome: nomeDe(n, acentos), arquivo, alvo: arquivo };
      try {
        const alvo = alvoDe(arquivo);
        return fs.existsSync(alvo) ? { nome: nomeDe(n, acentos), arquivo, alvo } : null;
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

module.exports = { listar, nomeDe, paradaDesde };
