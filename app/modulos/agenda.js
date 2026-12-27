// Módulo Agenda: a conversa com a API da agenda pessoal. Sem Electron aqui: quem
// guarda a sessão é o processo principal, pelas funções que ele passa.
'use strict';

class SemSessao extends Error {}

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const PRAZO = 20_000;
const INVALIDO = { erro: 'pedido inválido' };
const ACOES_LISTA = { feito: ['POST', '/feito'], reabrir: ['POST', '/reabrir'], apagar: ['DELETE', ''] };
const curto = (e) => String(e.message || e).slice(0, 200);

/** Respostas do ensaio, que não fala com a rede. */
function deEnsaio(tipo, dados, texto) {
  if (tipo === 'feito') return { status: 200, dados: { ok: true, pontos: 78, placar: dados.placar } };
  if (tipo === 'presente') return { status: 200, dados: { novo: true, presente: { id: 'presente', data: dados.hoje } } };
  // Uma frase de cada jeito: "comprar café" (lista), "casamento 23/01" (evento) e o resto.
  if (tipo === 'anotar' && /^comprar/.test(texto)) return { status: 201, dados: { lista: [{ id: 'ensaio', texto }], repetidos: [] } };
  if (tipo === 'anotar' && /^casamento/.test(texto)) return { status: 201, dados: { id: 'ensaio', titulo: texto, data: dados.hoje, hora: null, evento: true, perguntaPresente: true } };
  if (tipo === 'anotar') return { status: 201, dados: { id: 'ensaio', titulo: 'Anotado no ensaio', data: dados.hoje, hora: null } };
  return { status: 200, dados: { ok: true } };
}

/**
 * `ensaio`: função que devolve os dados na tela, ou null fora do ensaio.
 * `depois`: chamada quando uma ação termina (true = faltou entrar).
 */
function criarAgenda({ url, chave = null, guardarSessao = async () => {}, ensaio = null, depois = () => {} }) {
  let sessao = null;

  async function entrar(codigo) {
    const r = await fetch(`${url}/api/entrar`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ codigo }),
      signal: AbortSignal.timeout(PRAZO),
    });
    if (!r.ok) return false;
    const m = r.headers.getSetCookie().map((c) => /^sessao=([^;]+)/.exec(c)).find(Boolean);
    if (!m) return false;
    sessao = m[1];
    await guardarSessao(sessao);
    return true;
  }

  async function api(metodo, caminho, corpo, segunda = false) {
    if (!url) throw new Error('a agenda não está ligada no config.json');
    if (!sessao && chave && !segunda) await entrar(chave);
    const r = await fetch(url + caminho, {
      method: metodo,
      headers: { cookie: sessao ? `sessao=${sessao}` : '', 'content-type': 'application/json' },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      signal: AbortSignal.timeout(PRAZO),
    });
    if (r.status === 401) {
      sessao = null;
      if (!segunda && chave && (await entrar(chave))) return api(metodo, caminho, corpo, true);
      throw new SemSessao('entre de novo');
    }
    return { status: r.status, dados: await r.json().catch(() => ({})) };
  }

  async function acao(tipo, metodo, caminho, corpo, texto = '') {
    try {
      const r = ensaio ? deEnsaio(tipo, ensaio(), texto) : await api(metodo, caminho, corpo);
      depois(false);
      return r;
    } catch (e) {
      if (e instanceof SemSessao) depois(true);
      return { erro: curto(e) };
    }
  }
  const comData = (tipo) => (id, oc) => (ID.test(id) && DATA.test(oc) ? acao(tipo, 'POST', `/api/itens/${id}/${tipo}`, { ocorrencia: oc }) : INVALIDO);

  return {
    ligada: Boolean(url || ensaio),
    usarSessao: (s) => void (sessao = s || null),
    async painel() {
      const r = await api('GET', '/api/painel');
      if (r.status !== 200) throw new Error(r.dados.erro || `HTTP ${r.status}`);
      return r.dados;
    },
    /** O que a página pode pedir. Cada pedido é conferido antes de sair. */
    acoes: {
      feito: comData('feito'),
      reabrir: comData('reabrir'),
      presente: comData('presente'),
      anotar: (t) => (typeof t === 'string' && t.trim() && t.length <= 500 ? acao('anotar', 'POST', '/api/itens', { texto: t.trim() }, t) : { erro: 'texto vazio' }),
      apagar: (id) => (ID.test(id) ? acao('apagar', 'DELETE', `/api/itens/${id}`) : INVALIDO),
      lista(id, qual) {
        const a = Object.hasOwn(ACOES_LISTA, qual) ? ACOES_LISTA[qual] : null;
        return a && ID.test(id) ? acao('lista', a[0], `/api/lista/${id}${a[1]}`) : INVALIDO;
      },
      async entrar(codigo) {
        if (typeof codigo !== 'string' || !/^\d{6}$/.test(codigo.trim())) return { erro: 'são 6 dígitos' };
        try {
          if (!(await entrar(codigo.trim()))) return { erro: 'código errado ou vencido: mande /entrar ao bot de novo' };
        } catch (e) {
          return { erro: curto(e) };
        }
        await depois(false);
        return { ok: true };
      },
    },
  };
}

module.exports = { criarAgenda, SemSessao };
