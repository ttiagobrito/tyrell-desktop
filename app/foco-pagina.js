// A janela do cronômetro de foco. Quem conta é o processo principal. Esc fecha a
// janela, não o cronômetro.
'use strict';
(function () {
  const A = window.agenda;
  const $ = (id) => document.getElementById(id);
  const relogio = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  function mostrar({ foco, tempos }) {
    const vivo = Boolean(foco && !foco.acabou);
    $('aneis').innerHTML = window.Aneis.desenho(foco ? foco.fracao : 0, Boolean(foco && foco.parado));
    $('resta').textContent = foco ? relogio(foco.resta) : `${tempos[0]}:00`;
    $('situacao').textContent = !foco ? 'Escolha o tempo.' : foco.acabou ? `Foram ${foco.minutos} minutos. Hora da pausa.` : foco.parado ? 'Em pausa' : `De ${foco.minutos} minutos`;
    $('tempos').hidden = vivo;
    $('correndo').hidden = !vivo;
    $('pausar').textContent = foco && foco.parado ? 'Continuar' : 'Pausar';
    if (!$('tempos').childElementCount) {
      for (const n of tempos) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = `${n} min`;
        b.addEventListener('click', () => A.focoComecar(n));
        $('tempos').append(b);
      }
    }
  }
  $('pausar').addEventListener('click', () => A.focoPausar());
  $('encerrar').addEventListener('click', () => A.focoEncerrar());
  A.aoFoco(mostrar);
  A.foco().then(mostrar);
  addEventListener('keydown', (e) => e.key === 'Escape' && A.fecharFoco());
})();
