// Barra do topo (modo mesa): data, o que vem agora, uso do PC e hora.
// Um clique leva o painel para a frente ou para trás; o botão direito escolhe
// o que aparece (itens-barra.js).
'use strict';

(function () {
  const V = window.Vista;
  const A = window.agenda;
  const $ = (id) => document.getElementById(id);
  let estado = null;
  $('b-logo').innerHTML = window.Marca.piramide();

  /** Rótulo apagado e valor em destaque. Sem valor, o item some. */
  function par(id, rotulo, valor, dica) {
    const e = $(id);
    e.hidden = !valor;
    if (!valor) return;
    const b = document.createElement('b');
    b.textContent = valor;
    e.replaceChildren(`${rotulo} `, b);
    e.title = dica || '';
  }

  /** O próximo compromisso não corta: cedem antes, nesta ordem, os que o gráfico, o painel ou um clique já mostram. */
  const CEDEM = ['b-feriado', 'b-mem', 'b-cpu', 'b-claude5', 'b-claude7'];
  function caber() {
    const meio = $('b-meio');
    for (const id of CEDEM) $(id).classList.remove('cede');
    for (const id of CEDEM) {
      if (meio.scrollWidth <= meio.clientWidth) return;
      $(id).classList.add('cede');
    }
  }

  function desenhar() {
    for (const i of (estado && estado.barra) || []) $(`b-${i.id}`).classList.toggle('fora', !i.mostra);
    const ms = (estado && estado.relogioFixo) || Date.now();
    const d = estado && estado.dados;
    const tz = (d && d.tz) || 'America/Sao_Paulo';
    const hoje = V.dataDe(ms, tz);
    $('b-data').textContent = V.dataCurta(hoje);
    $('b-hora').textContent = V.horaDe(ms, tz);
    const f = d && V.linhaFeriado(d.feriados, hoje);
    $('b-feriado').textContent = f && f.hoje ? f.texto : '';

    $('b-paineis').hidden = !(estado && estado.paineis && estado.paineis.length);

    $('b-claude').hidden = !(estado && estado.terminal);
    $('b-code').hidden = !(estado && estado.code);
    $('b-r').hidden = !(estado && estado.r);
    $('b-rstudio').hidden = !(estado && estado.rstudio);
    $('b-git').hidden = !(estado && estado.git);

    $('b-fundo').hidden = !(estado && estado.fundos && estado.fundos.length);

    const meio = $('b-meio');
    const t = d ? V.textoBarra(d, ms, tz) : { texto: estado && estado.semAgenda ? '' : estado && estado.entrar ? 'Falta entrar: abra o painel' : 'Buscando a agenda…', alerta: false };
    meio.textContent = t.texto;
    meio.title = t.texto; // em dia cheio, o texto corta
    meio.classList.toggle('alerta', t.alerta === true);

    const dol = V.dolar(estado && estado.macro, hoje);
    par('b-dolar', 'US$', dol && `${dol.valor} ${dol.seta}`, dol && `Dólar PTAX, venda: ${dol.variacao}`);
    const selic = estado && estado.macro && estado.macro.selic;
    par('b-selic', 'SELIC', selic && V.numero(selic.valor), 'Meta da Selic, % ao ano');
    caber();
  }

  if (navigator.getBattery) {
    navigator.getBattery().then((b) => {
      const ler = () => {
        const n = Math.round(b.level * 100);
        par('b-bat', 'BAT', `${n}%${b.charging ? ' ⚡' : ''}`, b.charging ? 'Na tomada' : 'Na bateria');
        $('b-bat').classList.toggle('baixa', n <= 20 && !b.charging);
      };
      b.onlevelchange = ler;
      b.onchargingchange = ler;
      ler();
    });
  }

  /** Sessão e semana no mesmo gráfico. Sem leitura, só a moldura. */
  let tracado = null;
  function tracar(claude) {
    const svg = window.Grafico.miudo(claude);
    if (svg !== tracado) $('b-grafico').innerHTML = svg;
    tracado = svg;
  }
  tracar(null);

  A.aoMedir((s) => {
    par('b-cpu', 'CPU', s.cpu === null ? '' : `${Math.round(s.cpu)}%`, 'Uso do processador');
    par('b-mem', 'MEM', `${Math.round(s.memoria)}%`, 'Memória em uso');
    const tz = (estado && estado.dados && estado.dados.tz) || 'America/Sao_Paulo';
    for (const [id, qual, rotulo] of [['b-claude5', 'sessao', '5H'], ['b-claude7', 'semana', 'SEM']]) {
      const u = V.usoClaude(qual, s.claude && s.claude[qual], s.agora, tz);
      par(id, rotulo, u && u.texto, u && u.dica);
      $(id).classList.toggle('demais', Boolean(u && u.alerta));
    }
    tracar(s.claude);
    caber();
  });

  const botao = (id, fn) =>
    $(id).addEventListener('click', (e) => {
      e.stopPropagation();
      fn();
    });
  botao('b-claude', () => A.terminal());
  botao('b-arquivos', () => A.arquivos());
  botao('b-livros', () => A.livros());
  botao('b-code', () => A.code());
  botao('b-r', () => A.r());
  botao('b-rstudio', () => A.rstudio());
  botao('b-git', () => A.git());
  botao('b-fundo', () => A.proximoFundo());
  $('b-paineis').addEventListener('click', (e) => {
    e.stopPropagation();
    A.menuPaineis(e.currentTarget.getBoundingClientRect().left);
  });
  for (const id of ['b-grafico', 'b-claude5', 'b-claude7']) botao(id, () => A.uso($(id).getBoundingClientRect().left));
  botao('b-foco', () => {
    const r = $('b-foco').getBoundingClientRect();
    A.focoJanela(r.left + r.width / 2);
  });
  /** Correndo, os minutos em vermelho; em pausa, apagados. */
  function mostrarFoco({ foco }) {
    const vivo = foco && !foco.acabou;
    $('b-foco').textContent = !foco ? 'Foco' : foco.acabou ? 'Foco ✓' : `${foco.parado ? '❚❚ ' : ''}${Math.ceil(foco.resta / 60)} min`;
    $('b-foco').classList.toggle('vivo', Boolean(vivo && !foco.parado));
    caber();
  }
  A.aoFoco(mostrarFoco);
  A.foco().then(mostrarFoco);
  $('faixa').addEventListener('click', () => A.painel());
  document.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const fundo = e.target.closest('#b-fundo');
    if (fundo) A.menuFundos(fundo.getBoundingClientRect().left);
    else A.menuBarra(e.clientX);
  });
  A.aoMudar((s) => {
    estado = s;
    desenhar();
  });
  A.estado().then((s) => {
    estado = s;
    desenhar();
  });
  // O relógio da barra acerta no segundo em que o minuto vira.
  (function relogio() {
    desenhar();
    setTimeout(relogio, 60_000 - (Date.now() % 60_000) + 50);
  })();
})();
