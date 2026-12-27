// Mostra o progresso real dos módulos. Clique ou Esc fecha.
'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  const M = window.Marca;
  $('logo').innerHTML = M.piramide(true);
  $('nome').innerHTML = M.letreiro();
  for (const e of document.querySelectorAll('.uni')) e.innerHTML = M.origami();
  (function relogio() {
    const h = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    $('hora').textContent = $('hora-reflexo').textContent = h;
    setTimeout(relogio, 60_000 - (Date.now() % 60_000) + 50);
  })();
  const blocos = Array.from({ length: 28 }, () => $('blocos').appendChild(document.createElement('i')));

  function escala() {
    // Pela altura: o chão fica em 88,25% da tela e o desenho acompanha.
    const k = Math.min(innerWidth / 1280, innerHeight / 800);
    for (const id of ['palco', 'frente']) $(id).style.transform = `scale(${k})`;
    const sobra = (innerHeight - 800 * k) * 0.8825;
    $('palco').style.top = `${sobra}px`;
    $('frente').style.top = `${sobra}px`;
  }
  escala();
  addEventListener('resize', escala);

  function mostrar(q) {
    const acesos = Math.round((28 * q.vistos) / q.total);
    blocos.forEach((b, i) => b.classList.toggle('on', i < acesos));
    $('texto').textContent = q.texto;
    $('conta').textContent = `${q.ligados} de ${q.total} interligados`;
  }
  window.abertura.aoMudar(mostrar);
  window.abertura.quadro().then(mostrar);
  addEventListener('click', () => window.abertura.fechar());
  addEventListener('keydown', (e) => e.key === 'Escape' && window.abertura.fechar());
})();
