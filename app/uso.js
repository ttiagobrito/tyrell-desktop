// O gráfico do uso e os números de cada janela. Esc fecha.
'use strict';
(function () {
  const V = window.Vista;
  const TZ = 'America/Sao_Paulo';

  function mostrar({ claude, agora }) {
    document.getElementById('grafico').innerHTML = window.Grafico.grande(claude);
    for (const qual of ['sessao', 'semana']) {
      const s = document.getElementById(qual);
      const j = claude && claude[qual];
      const u = V.usoClaude(qual, j, agora, TZ);
      const b = s.querySelector('b');
      b.textContent = j ? `${j.usado}%` : '';
      b.classList.toggle('demais', Boolean(j && j.usado >= 100));
      s.querySelector('.linhas').replaceChildren(
        ...(u ? u.linhas : [{ texto: 'Sem leitura ainda.' }, { texto: 'O número chega quando o Claude responde no terminal.' }]).map((l) => {
          const d = document.createElement('div');
          d.textContent = l.texto;
          if (l.demais) d.className = 'demais';
          return d;
        }),
      );
    }
  }
  window.agenda.aoMedir(mostrar);
  window.agenda.medidas().then(mostrar);
  addEventListener('keydown', (e) => e.key === 'Escape' && window.agenda.fecharUso());
})();
