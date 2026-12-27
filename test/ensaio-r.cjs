// Prova do R dentro do Tyrell, com o R de verdade e as janelas fora da tela:
//   cd app && npx electron . --dados=../test/fixtures/painel-ensaio.json --foto=C:/tmp/r.png --ensaio-r=../test/ensaio-r.cjs
// Com --rstudio=sim prova só o RStudio, que é aberto e fechado aqui.
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const foto = process.argv.find((a) => a.startsWith('--foto=')).slice(7);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function ate(nome, teste, limite = 12_000) {
  const inicio = Date.now();
  while (Date.now() - inicio < limite) {
    const v = await teste();
    if (v) return console.log(`ok     ${nome}`), v;
    await espera(100);
  }
  console.log(`FALHA  ${nome}`);
  return null;
}
const vivos = () => execFileSync('tasklist', ['/FI', 'IMAGENAME eq Rterm.exe', '/FO', 'CSV', '/NH'], { encoding: 'utf8' }).split('\n').filter((l) => /Rterm/i.test(l)).length;
const fotografar = async (win, nome) => {
  win.showInactive(); // fora da tela; escondida, não há o que fotografar
  await espera(400);
  fs.writeFileSync(foto.replace(/\.png$/, `-${nome}.png`), (await win.pagina.capturePage()).toPNG());
};

module.exports = async ({ janela, abrirRStudio, externa, RSTUDIO }) => {
  if (process.argv.includes('--rstudio=sim')) return rstudio({ janela, abrirRStudio, externa, RSTUDIO });
  const antes = vivos();
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrell ensaio ação '));
  fs.mkdirSync(path.join(raiz, 'R'));
  const script = path.join(raiz, 'R', '01_ensaio.R');
  fs.writeFileSync(path.join(raiz, 'R', 'apoio.R'), 'apoio <- "carregado"\n');
  fs.writeFileSync(script, `source("R/apoio.R", encoding = "UTF-8")
suppressPackageStartupMessages(library(ggplot2))
cat("inflação à vista\\n")
tibble::as_tibble(head(mtcars, 3))
plot(1:10, main = "Base: ação"); lines(1:10)
ggplot(mtcars, aes(wt, mpg)) + geom_point() + labs(title = "ggplot: inflação")
ggsave("fora.png", width = 3, height = 2)
par(mfrow = c(1, 2)); hist(mtcars$mpg); hist(mtcars$wt)
stop("erro de propósito")
`);

  // Pelo botão da janela Arquivos, como no uso.
  const arqs = janela.abrirArquivos({ mostrar: false });
  const naPagina = (js) => arqs.pagina.executeJavaScript(js);
  await ate('Arquivos abre', () => naPagina(`typeof ir === 'function' && document.querySelectorAll('#lugares button').length > 1`).catch(() => false));
  await naPagina(`ir(${JSON.stringify(path.dirname(script))})`);
  await ate('▶ rodar aparece nos dois .R', () => naPagina(`[...document.querySelectorAll('.ver')].filter((b) => b.textContent.includes('rodar')).length === 2`));
  await fotografar(arqs, 'arquivos');
  await naPagina(`[...document.querySelectorAll('.item')].find((i) => i.textContent.includes('01_ensaio')).querySelector('.ver').click()`);
  const r = await ate('o console abre', () => janela.grupo.find((w) => w.tipo === 'r'));
  if (!r) return;
  arqs.close();
  const tela = () => r.pagina.executeJavaScript(`(() => { const b = agendaTerminal.buffer.active; let t = ''; for (let i = 0; i < b.length; i++) t += b.getLine(i).translateToString(true) + '\\n'; return t; })()`);
  const tem = (texto) => tela().then((t) => t.includes(texto), () => false);
  await ate('acento na saída', () => tem('inflação à vista'));
  await ate('erro no meio deixa o console aberto', () => tem('erro de propósito'));
  const g = await ate('três gráficos, sem contar o ggsave', () => r.telaGraficos && !r.telaGraficos.isDestroyed() && fs.readdirSync(r.graficos).filter((n) => n.endsWith('.png')).length === 3 && r.telaGraficos);
  await ate('o ggsave gravou na raiz do projeto', () => fs.existsSync(path.join(raiz, 'fora.png')));
  if (g) {
    await ate('a janela dos gráficos mostra o último', () => g.pagina.executeJavaScript(`document.getElementById('conta').textContent === '3 de 3' && document.getElementById('grafico').naturalWidth > 1000`));
    await fotografar(g, 'graficos');
    await g.pagina.executeJavaScript(`document.getElementById('antes').click()`);
    await ate('a seta volta um', () => g.pagina.executeJavaScript(`document.getElementById('conta').textContent === '2 de 3'`));
  }
  await fotografar(r, 'console');
  r.pty.write('cat(apoio, "objeto é", 40 + 2, "\\n")\r');
  await ate('a largura do R é a do console', async () => {
    r.pty.write('cat("L", getOption("width"), "\\n")\r');
    await espera(400);
    return tem(`L ${r.medidas.cols}`);
  });
  await ate('objetos ficam na memória; acento digitado', () => tem('carregado objeto é 42'));
  r.pty.write('repeat Sys.sleep(0.1)\r');
  await espera(500);
  r.pty.write('\x03');
  await espera(300);
  r.pty.write('cat("depois", 1 + 1, "\\n")\r');
  await ate('Ctrl+C interrompe e o R segue', () => tem('depois 2'));
  console.log(janela.abrirR({ script, mostrar: false }) === r ? 'ok     rodar de novo o mesmo script não abre outra janela' : 'FALHA  janela repetida');

  // ↻: sessão nova, com o script já mudado e terminando em quit().
  const pasta = r.graficos;
  fs.writeFileSync(script, 'cat("segunda vez:", exists("apoio"), "\\n")\nplot(1)\nquit("no")\n');
  r.webContents.executeJavaScript(`document.querySelector('[data-acao=rodar]').click()`);
  await ate('↻ roda o arquivo novo num R limpo', () => tem('segunda vez: FALSE'));
  await ate('quit() no script deixa a janela aberta, com aviso', () => tem('O R fechou.'));
  await ate('a pasta de gráficos da sessão anterior some', () => !fs.existsSync(pasta));
  r.webContents.executeJavaScript(`document.querySelector('[data-acao=rodar]').click()`);
  await ate('↻ funciona depois do quit()', () => tem('O R fechou.'));

  const livre = janela.abrirR({ mostrar: false });
  await ate('console livre', () => livre.pty);
  await espera(1500);
  livre.pty.write('repeat 1\r');
  const pastas = [r.graficos, livre.graficos];
  r.close();
  livre.close();
  await ate('fechar com conta em curso não deixa R rodando', () => vivos() <= antes);
  await ate('as pastas de gráficos somem', () => pastas.every((p) => !p || !fs.existsSync(p)));
  console.log(`${janela.grupo.length === 0 ? 'ok    ' : 'FALHA '} todas as janelas fecharam (${janela.grupo.map((w) => w.tipo)})`);
  fs.rmSync(raiz, { recursive: true, force: true });
};

/** Um RStudio com configuração e sessão próprias: o de quem usa, e o que não foi salvo nele, ficam de fora. */
async function rstudio({ janela, abrirRStudio, externa, RSTUDIO }) {
  const casa = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrell-rstudio-'));
  process.env.RSTUDIO_CONFIG_HOME = path.join(casa, 'config');
  process.env.RSTUDIO_DATA_HOME = path.join(casa, 'dados');
  const projeto = path.join(casa, 'ensaio.Rproj');
  fs.writeFileSync(projeto, 'Version: 1.0\n\nRestoreWorkspace: No\nSaveWorkspace: No\n');
  const antes = new Set(externa.procurar(RSTUDIO).map((w) => String(w.h)));
  const meu = () => externa.procurar(RSTUDIO).find((w) => !antes.has(String(w.h)));
  janela.abrirArquivos({ mostrar: false }).showInactive();
  abrirRStudio(projeto);
  const win = await ate('o .Rproj abre numa janela dele e entra na divisão', () => janela.grupo.find((w) => w.tipo === 'externa'));
  if (!win) return;
  const { pid } = meu();
  await ate('é a janela principal, com o projeto', () => win.getTitle().includes(path.basename(casa)));
  console.log('título:', win.getTitle(), '| janelas dele:', externa.procurar(RSTUDIO).map((w) => w.titulo).join(' | '));
  const [arqs] = janela.grupo;
  const sozinha = () => arqs.getBounds().width;
  const metade = sozinha();
  execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -Name U -Namespace T -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindowAsync(System.IntPtr h,int c);'; [void][T.U]::ShowWindowAsync([IntPtr]${win.h},6)`]);
  await ate('minimizado, a outra janela ocupa o lugar', () => sozinha() > metade * 1.5);
  win.restore();
  await ate('restaurado, volta à divisão', () => sozinha() === metade);
  win.setBounds({ x: 200, y: 60, width: 1000, height: 640 }); // o RStudio lembra a posição: não a de fora da tela
  await espera(300);
  execFileSync('taskkill', ['/PID', String(pid)]); // pede para fechar, sem /F
  await ate('fechado, sai da divisão', () => !janela.grupo.includes(win));
  await espera(1000);
  fs.rmSync(casa, { recursive: true, force: true, maxRetries: 5 });
}
