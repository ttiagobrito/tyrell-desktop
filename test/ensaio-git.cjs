// Prova da janela Git dentro do Tyrell, com repositórios criados aqui e as janelas fora da tela:
//   cd app && npx electron . --dados=../test/fixtures/painel-ensaio.json --foto=C:/tmp/g.png --repos=C:/tmp/repos --ensaio-git=../test/ensaio-git.cjs
// A pasta de --repos precisa estar vazia ou não existir.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const arg = (n) => process.argv.find((a) => a.startsWith(`--${n}=`)).slice(n.length + 3);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function ate(nome, teste, limite = 12_000) {
  const inicio = Date.now();
  while (Date.now() - inicio < limite) {
    if (await Promise.resolve(teste()).catch(() => false)) return console.log(`ok     ${nome}`), true;
    await espera(100);
  }
  console.log(`FALHA  ${nome}`);
  return false;
}

module.exports = async ({ janela }) => {
  const base = path.resolve(arg('repos'));
  if (fs.existsSync(base) && fs.readdirSync(base).length) throw new Error('--repos precisa ser uma pasta vazia');
  const pasta = path.join(base, 'projeto');
  fs.mkdirSync(pasta, { recursive: true });
  const git = (...a) => execFileSync('git', a, { cwd: pasta, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const grava = (n, t) => fs.writeFileSync(path.join(pasta, n), t);
  const commit = (m) => (git('add', '-A'), git('commit', '-q', '--allow-empty', '-m', m));
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Ensaio');
  git('config', 'user.email', 'ensaio@example.com');
  git('config', 'core.autocrlf', 'false');
  grava('modelo.R', 'library(fixest)\nm <- feols(y ~ x, dados)\nsummary(m)\n');
  commit('primeiro modelo');
  git('init', '-q', '--bare', '-b', 'main', path.join(base, 'fora.git'));
  git('remote', 'add', 'origin', path.join(base, 'fora.git'));
  git('push', '-q', '-u', 'origin', 'main');
  git('switch', '-qc', 'tabela');
  grava('tabela.tex', 'x\n');
  commit('tabela de resultados');
  git('switch', '-q', 'main');
  commit('texto da introdução');
  git('switch', '-qc', 'figuras');
  commit('mapa por município');
  git('switch', '-q', 'main');
  git('merge', '-q', '--no-ff', '-m', 'junta a tabela', 'tabela');
  commit('revisa a conclusão');
  grava('modelo.R', 'library(fixest)\nm <- feols(y ~ x | uf + ano, dados, cluster = ~uf)\nsummary(m)\n');
  fs.rmSync(path.join(pasta, 'tabela.tex'));
  grava('inflação nova.csv', 'ano;valor\n2026;4,1\n');

  const win = janela.abrirGit({ mostrar: false });
  const js = (c) => win.pagina.executeJavaScript(c);
  const texto = (id) => js(`document.getElementById('${id}').textContent`);
  const fotografar = async (nome) => {
    win.showInactive();
    await espera(400);
    fs.writeFileSync(path.resolve(arg('foto')).replace(/\.png$/, `-git-${nome}.png`), (await win.pagina.capturePage()).toPNG());
  };
  await ate('abre no repositório, com três mudanças', async () => (await texto('lista')).includes('MUDOU  3'));
  await ate('diz o que falta enviar', async () => (await texto('remoto')).includes('por enviar') && (await texto('enviar')) === 'Enviar para origin/main');
  await js(`[...document.querySelectorAll('.item')].find((i) => i.textContent.includes('modelo.R')).click()`);
  await ate('a diferença mostra a linha que entrou', () => js(`document.querySelector('#diff .mais').textContent.includes('cluster')`));
  await ate('commit desligado sem nada marcado', () => js(`document.getElementById('commit').disabled`));
  win.pagina.focus();
  win.pagina.sendInputEvent({ type: 'keyDown', keyCode: 'Space' });
  win.pagina.sendInputEvent({ type: 'keyUp', keyCode: 'Space' });
  await ate('Espaço marca o escolhido', async () => (await texto('lista')).includes('VAI NO COMMIT  1'));
  await js(`[...document.querySelectorAll('.item')].find((i) => i.textContent.includes('modelo.R')).click(); document.getElementById('mensagem').value = 'efeitos fixos e cluster'; document.getElementById('mensagem').dispatchEvent(new Event('input'))`);
  await fotografar('mudancas');
  await js(`document.getElementById('commit').click()`);
  await ate('o commit sai só com o marcado', () => git('show', '--stat', '--format=%s').includes('efeitos fixos e cluster') && !git('show', '--stat').includes('csv'));
  await ate('as outras duas mudanças ficam', async () => (await texto('lista')).includes('MUDOU  2'));
  await js(`document.getElementById('enviar').click()`);
  await ate('enviar leva o ramo ao remoto', () => git('rev-parse', 'main') === git('rev-parse', 'origin/main'));
  await ate('e o botão some', () => js(`document.getElementById('enviar').hidden`));
  grava('depois.txt', '1');
  await ate('mudança feita por fora aparece sozinha', async () => (await texto('lista')).includes('depois.txt'));
  await js(`document.getElementById('aba-historico').click(); document.querySelectorAll('.commit')[2].click()`);
  await ate('histórico com os rastros e o ramo separado', () => js(`document.querySelectorAll('.commit svg').length === 7 && document.querySelectorAll('.c1').length > 0`));
  await espera(400);
  await fotografar('historico');
  // Outra janela não alcança o Git.
  const arqs = janela.abrirArquivos({ mostrar: false });
  await ate('as duas dividem a tela', () => win.getBounds().x !== arqs.getBounds().x);
  await fotografar('meia-tela');
  arqs.close();
  win.close();
  await ate('fechou', () => !janela.grupo.length);
};
