// Ponte entre a página e o processo principal: só estas funções, nada de Node.
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('agenda', {
  estado: () => ipcRenderer.invoke('estado'),
  aoMudar: (fn) => ipcRenderer.on('estado', (_e, s) => fn(s)),
  feito: (id, ocorrencia) => ipcRenderer.invoke('feito', id, ocorrencia),
  reabrir: (id, ocorrencia) => ipcRenderer.invoke('reabrir', id, ocorrencia),
  anotar: (texto) => ipcRenderer.invoke('anotar', texto),
  apagar: (id) => ipcRenderer.invoke('apagar', id),
  /** Lista sem prazo: 'feito', 'reabrir' ou 'apagar'. */
  lista: (id, acao) => ipcRenderer.invoke('lista', id, acao),
  presente: (id, ocorrencia) => ipcRenderer.invoke('presente', id, ocorrencia),
  entrar: (codigo) => ipcRenderer.invoke('entrar', codigo),
  altura: (h) => ipcRenderer.send('altura', h),
  ocultar: () => ipcRenderer.send('ocultar'),
  /** Dia recolhido: lê e grava nas preferências do widget. */
  recolhido: () => ipcRenderer.invoke('recolhido'),
  recolher: (v) => ipcRenderer.send('recolhido', v === true),
  /** Modo mesa: uso do PC a cada poucos segundos, e o painel para a frente ou para trás. */
  aoMedir: (fn) => ipcRenderer.on('sistema', (_e, s) => fn(s)),
  medidas: () => ipcRenderer.invoke('medidas'),
  /** O gráfico do uso do Claude, sob a barra. */
  uso: (x) => ipcRenderer.send('uso', x),
  fecharUso: () => ipcRenderer.send('fechar-uso'),
  /** Cronômetro de foco: a janelinha sob a barra, o quadro { foco, tempos } e as ações. */
  foco: () => ipcRenderer.invoke('foco'),
  aoFoco: (fn) => ipcRenderer.on('foco', (_e, q) => fn(q)),
  focoJanela: (x) => ipcRenderer.send('foco-janela', x),
  focoComecar: (minutos) => ipcRenderer.send('foco-comecar', minutos),
  focoPausar: () => ipcRenderer.send('foco-pausar'),
  focoEncerrar: () => ipcRenderer.send('foco-encerrar'),
  fecharFoco: () => ipcRenderer.send('fechar-foco'),
  /** Lançador: abrir a janela dele, procurar, abrir um resultado da busca `vez`, e fechar. */
  lancador: () => ipcRenderer.send('lancador'),
  aoAbrirLancador: (fn) => ipcRenderer.on('lancador-aberto', () => fn()),
  lancadorBuscar: (texto) => ipcRenderer.invoke('lancador-buscar', texto),
  lancadorAbrir: (vez, i) => ipcRenderer.send('lancador-abrir', vez, i),
  lancadorAltura: (h) => ipcRenderer.send('lancador-altura', h),
  lancadorFechar: () => ipcRenderer.send('lancador-fechar'),
  painel: () => ipcRenderer.send('painel'),
  /** Painéis da pasta de atalhos: abre um pelo número, ou mostra o menu sob a barra. */
  abrir: (id) => ipcRenderer.send('abrir', id),
  terminal: () => ipcRenderer.send('terminal'),
  /** Janela Arquivos, VS Code na divisão da tela, e um dos últimos arquivos pelo número. */
  arquivos: () => ipcRenderer.send('arquivos'),
  livros: () => ipcRenderer.send('livros'),
  code: () => ipcRenderer.send('code'),
  /** Console do R, e o RStudio na divisão da tela. */
  r: () => ipcRenderer.send('r'),
  rstudio: () => ipcRenderer.send('rstudio'),
  git: () => ipcRenderer.send('git'),
  abrirRecente: (id) => ipcRenderer.send('abrir-recente', id),
  /** Esconde o painel: as janelas abertas passam a dividir a tela inteira. */
  minimizar: () => ipcRenderer.send('minimizar'),
  /** Plano de fundo: o próximo, um pela chave, o menu de miniaturas e cada miniatura. */
  proximoFundo: () => ipcRenderer.send('fundo'),
  fundo: (chave) => ipcRenderer.send('fundo', chave),
  menuFundos: (x) => ipcRenderer.send('menu-fundos', x),
  miniatura: (chave) => ipcRenderer.invoke('miniatura', chave),
  menuPaineis: (x) => ipcRenderer.send('menu-paineis', x),
  /** O que aparece na barra: mostra o menu, e liga ou desliga um item. */
  menuBarra: (x) => ipcRenderer.send('menu-barra', x),
  itemBarra: (id) => ipcRenderer.send('barra-item', id),
  fecharMenu: () => ipcRenderer.send('fechar-menu'),
  pronto: () => ipcRenderer.send('pronto'),
});
