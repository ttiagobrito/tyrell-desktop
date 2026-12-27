// O que a barra do topo mostra, à escolha de quem usa (botão direito na barra).
// Data e hora ficam sempre.
'use strict';

const ITENS = [
  { id: 'paineis', nome: 'Botão Painéis' },
  { id: 'arquivos', nome: 'Botão Arquivos' },
  { id: 'livros', nome: 'Botão Biblioteca' },
  { id: 'claude', nome: 'Botão Claude' },
  { id: 'code', nome: 'Botão VS Code' },
  { id: 'r', nome: 'Botão R', padrao: false },
  { id: 'rstudio', nome: 'Botão RStudio', padrao: false },
  { id: 'git', nome: 'Botão Git', padrao: false },
  { id: 'fundo', nome: 'Botão Fundo' },
  { id: 'foco', nome: 'Botão Foco' },
  { id: 'meio', nome: 'Próximo compromisso' },
  { id: 'cpu', nome: 'Processador (CPU)' },
  { id: 'mem', nome: 'Memória' },
  { id: 'grafico', nome: 'Claude: gráfico' },
  { id: 'claude5', nome: 'Claude: sessão de 5 h' },
  { id: 'claude7', nome: 'Claude: semana' },
  { id: 'dolar', nome: 'Dólar', padrao: false },
  { id: 'selic', nome: 'Selic', padrao: false },
  { id: 'bat', nome: 'Bateria' },
];

/** Lista com `mostra`, a partir do que foi guardado ({ id: true|false }). */
const itens = (guardado) => ITENS.map(({ id, nome, padrao }) => ({ id, nome, mostra: typeof guardado?.[id] === 'boolean' ? guardado[id] : padrao !== false }));

/** O que guardar depois de virar a chave de um item. Id desconhecido não muda nada. */
function virar(guardado, id) {
  const item = itens(guardado).find((i) => i.id === id);
  return item ? { ...guardado, [id]: !item.mostra } : { ...guardado };
}

module.exports = { itens, virar };
