// Lista que desce da barra: os painéis (botão "Painéis"), o que a barra mostra
// (botão direito) ou os planos de fundo (botão direito em "Fundo"). Some com Esc ou
// ao clicar fora; escolher um painel também a fecha. Os fundos deixam a lista
// aberta, para experimentar vários.
'use strict';
const A = window.agenda;
const $opcoes = document.getElementById('opcoes');

function opcao(texto, papel, aoClicar) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'ficha';
  b.setAttribute('role', papel);
  b.textContent = texto;
  b.addEventListener('click', aoClicar);
  return b;
}

/** Miniaturas já pedidas, pela chave. */
const fotos = new Map();
function foto({ nome, chave }) {
  if (!fotos.has(chave)) {
    const img = document.createElement('img');
    img.alt = '';
    A.miniatura(chave).then((src) => src && (img.src = src));
    const b = opcao('', 'menuitemradio', () => A.fundo(chave));
    b.className = 'ficha foto';
    b.setAttribute('aria-label', `Plano de fundo ${nome}`);
    b.title = nome;
    b.append(img);
    fotos.set(chave, b);
  }
  return fotos.get(chave);
}

function montar(s) {
  if (!s) return;
  $opcoes.classList.toggle('fotos', s.menu === 'fundos');
  if (s.menu === 'fundos') {
    const novas = s.fundos.map(foto);
    // Só troca a lista se ela mudou: assim o foco do teclado fica onde estava.
    if (novas.length !== $opcoes.children.length || novas.some((b, i) => b !== $opcoes.children[i])) $opcoes.replaceChildren(...novas);
    novas.forEach((b, i) => b.setAttribute('aria-checked', String(s.fundos[i].nome === s.fundo)));
    return;
  }
  const naBarra = s.menu === 'barra';
  const foco = [...$opcoes.children].indexOf(document.activeElement);
  $opcoes.replaceChildren(
    ...(naBarra
      ? s.barra.map((i) => {
          const b = opcao(`${i.mostra ? '[x]' : '[ ]'} ${i.nome}`, 'menuitemcheckbox', () => A.itemBarra(i.id));
          b.setAttribute('aria-checked', String(i.mostra));
          b.classList.toggle('desligada', !i.mostra);
          return b;
        })
      : s.paineis.map((p) => {
          const b = opcao(p.parada ? `⚠ ${p.nome}` : p.nome, 'menuitem', () => A.abrir(p.id));
          if (p.parada) b.title = `Sem atualizar desde ${p.parada.split('-').reverse().join('/')}`;
          return b;
        })),
  );
  // Marcar um item redesenha a lista: o foco do teclado continua nele.
  if (naBarra && foco >= 0) $opcoes.children[foco]?.focus();
}
A.aoMudar(montar);
A.estado().then(montar);
document.addEventListener('keydown', (e) => e.key === 'Escape' && A.fecharMenu());
