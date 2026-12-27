// Gráficos do console R: mostra o mais novo; as setas voltam aos anteriores.
'use strict';

const A = window.graficos;
const $ = (id) => document.getElementById(id);
let lista = [];
let atual = 0;

function mostrar(i) {
  atual = Math.max(0, Math.min(i, lista.length - 1));
  const g = lista[atual];
  $('grafico').hidden = !g;
  if (g && $('grafico').src !== g.url) $('grafico').src = g.url;
  $('grafico').alt = g ? `Gráfico ${atual + 1} de ${lista.length}` : '';
  $('conta').textContent = g ? `${atual + 1} de ${lista.length}` : 'Nenhum gráfico nesta sessão';
  $('antes').disabled = atual === 0;
  $('depois').disabled = atual >= lista.length - 1;
  $('copiar').disabled = $('salvar').disabled = !g;
  $('aviso').textContent = '';
}
async function copiar() {
  if (lista[atual]) $('aviso').textContent = (await A.copiar(lista[atual].nome)) ? 'Copiado.' : 'Não consegui copiar.';
}
async function salvar() {
  if (lista[atual]) $('aviso').textContent = $('aviso').title = (await A.salvar(lista[atual].nome)) || '';
}

A.aoReceber((nova) => {
  // Gráfico novo ou refeito vai para a tela; se nada mudou, fica onde se estava.
  const antes = new Set(lista.map((g) => g.url));
  const mudou = nova.findLastIndex((g) => !antes.has(g.url));
  lista = nova;
  mostrar(mudou >= 0 ? mudou : atual);
});
$('antes').addEventListener('click', () => mostrar(atual - 1));
$('depois').addEventListener('click', () => mostrar(atual + 1));
$('copiar').addEventListener('click', copiar);
$('salvar').addEventListener('click', salvar);
document.addEventListener('keydown', (e) => {
  const tecla = e.key.toLowerCase();
  if (e.key === 'ArrowLeft') mostrar(atual - 1);
  else if (e.key === 'ArrowRight') mostrar(atual + 1);
  else if (e.ctrlKey && !e.altKey && tecla === 'c') copiar();
  else if (e.ctrlKey && !e.altKey && tecla === 's') salvar();
  else return;
  e.preventDefault();
});
A.pronto();
