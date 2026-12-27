# Tyrell

Um desktop para o Windows 11 inspirado em Blade Runner e Akira. Fica por cima do Windows, sem trocar nada nele: uma barra no topo, um painel à esquerda e janelas que dividem a tela sozinhas.

![Abertura: a pirâmide, a hora em vermelho e o unicórnio de origami](previa/abertura.png)

| Git, com os ramos em rastros de luz | Foco, com os anéis que sobem |
|---|---|
| ![Janela Git](previa/git.png) | <img src="previa/foco.png" alt="Cronômetro de foco" width="230"> |

O que tem: lançador, gerenciador de arquivos, biblioteca de PDFs com busca dentro do texto, leitor de Markdown, terminal com o Claude Code, console do R com gráficos, janela Git, cronômetro de foco, planos de fundo e VS Code e RStudio na mesma divisão da tela. Cada parte só aparece se o programa dela existe no PC ou se foi configurada.

É um projeto pessoal, em português, feito para servir de base: copie, tire o que não usa e troque as cores.

## Instalar

Precisa de Windows 11 e Node 24 ou mais novo. Git, R, RStudio, VS Code e Claude Code são opcionais.

```
git clone <endereço deste repositório> tyrell
cd tyrell
npm ci
npm ci --prefix app
node app/node_modules/electron/install.js
npm start
```

- Nunca use `--omit=optional`: apaga o koffi, de que a barra depende.
- Na primeira vez, o Tyrell passa a abrir junto com o Windows. Para desligar: botão direito no ícone da bandeja, "Iniciar com o Windows".
- Para sair: o mesmo menu, "Sair do Tyrell".

## Configurar

Funciona sem configuração. Para ajustar, copie `config.exemplo.json` para `config.json` e deixe só o que quiser mudar; ele não vai para o git. Nos caminhos, `~` é a pasta do usuário.

| Chave | O que faz | Sem ela |
|---|---|---|
| `terminal` | pasta em que o terminal abre já com o Claude Code; a pasta acima dela é a "pasta dos projetos" | sem o botão Claude; os projetos são procurados em Documentos |
| `atalhos` | pasta com atalhos (`.lnk`, `.url`, `.html`, `.pdf`); cada um vira um botão em Painéis | sem Painéis |
| `acentos` | troca palavras nos nomes desses botões | os nomes ficam como nos arquivos |
| `lugares` | pastas à esquerda na janela Arquivos | projetos, terminal e Downloads |
| `biblioteca` | pastas de PDFs que `entram` ou ficam `fora`; `minimo` é o menor número de páginas | Documentos e Downloads |
| `foraDoLancador` | pastas em que o lançador não procura | procura em todas |
| `fundos` | pasta de imagens para o botão Fundo | a cidade que vem com o programa |
| `ajustesFundos` | por imagem: `girar`, `x` e `modo` (veja `app/fundos.js`) | encaixe automático |
| `temaPaineis` | um CSS seu, aplicado às páginas abertas em Painéis | só o tema do Tyrell |
| `brasil` | `true` mostra dólar, Selic, IPCA, desemprego e Focus, do Banco Central | sem o quadro |
| `r` | pasta do R | a versão mais nova instalada |
| `agenda` | endereço de uma agenda sua (veja abaixo) | sem os quadros da agenda |

O botão direito na barra escolhe o que aparece nela.

| Atalho | Abre |
|---|---|
| `Ctrl+Alt+P` | lançador |
| `Ctrl+Alt+A` | painel, para a frente ou para trás |
| `Ctrl+Alt+T` | terminal com o Claude |
| `Ctrl+Alt+L` | Biblioteca |
| `Ctrl+Alt+G` | Git |
| `Ctrl+Alt+R` | console do R |

## Lançador

`Ctrl+Alt+P` abre um campo só (também no ícone Procurar do painel e na bandeja). Acha pelo nome livros, arquivos, painéis e programas do menu Iniciar, e o melhor grupo vem primeiro. Setas escolhem, `Enter` abre, `Esc` fecha.

- `Ctrl+Enter`: procura o que se digitou dentro dos PDFs, na Biblioteca.
- `Shift+Enter`: anota na agenda, com Desfazer.
- "Perguntar ao Claude": abre o terminal já com a pergunta. Se há um terminal aberto, só cola o texto; quem envia é você.

- `foco 40`: começa um cronômetro de 40 minutos.

Procura arquivos na pasta dos projetos, em Downloads e no OneDrive, menos nas pastas de `foraDoLancador`. A lista é relida a cada abertura, sem índice guardado.

## R

Usa o R já instalado no Windows (a versão mais nova, ou a pasta em `r` no `config.json`), sem mudar nada nele.

- `Ctrl+Alt+R`, ou o ícone R: console livre, na pasta do `terminal`.
- Janela Arquivos, `▶ rodar` na linha de um `.R`: abre um R novo, roda o script inteiro e deixa o console aberto com os objetos. Se o script já tem janela, ela só vem para a frente; `↻ rodar de novo`, na moldura, recomeça do zero e perde o que estava na memória.
- Pasta de trabalho: a de cima, se o script está numa pasta `R`; senão, a do `.Rproj` mais próximo; senão, a do script. Aparece na primeira linha.
- `rodar("R/02_modelo.R")` no console roda outro script na mesma sessão.
- Os gráficos aparecem numa janela ao lado: setas para trocar, `Ctrl+C` copia, `Ctrl+S` salva. São temporários e somem com o console. `ggsave()` e `png()` gravam onde sempre gravaram.
- Clicar num `.R` abre no VS Code. Um `.Rproj` abre no RStudio, que divide a tela com as outras janelas; o Tyrell nunca o fecha.
- Os botões R e RStudio da barra vêm desligados: botão direito na barra liga.

Prova com o R de verdade: `test/ensaio-r.cjs` (o comando está no começo do arquivo).

## Git

`Ctrl+Alt+G`, ou o ícone Git: os repositórios da pasta dos projetos, um botão para cada.

- **Mudanças:** clicar mostra a diferença; `[ ]` ou `Espaço` põe no commit ou tira dele; o filtro e "marcar os N" servem para muitos de uma vez. `Enter` abre o arquivo. `Ctrl+Enter` na mensagem faz o commit, e os ganchos do repositório rodam.
- **Histórico:** os últimos 150 commits, com cada ramo num rastro de luz.
- **Enviar** leva só o ramo atual, sem nunca forçar. "Por receber" vale desde a última consulta ao GitHub, porque a janela não consulta sozinha.
- Descartar mudança, trocar de ramo, juntar e receber ficam para o terminal.
- O botão da barra vem desligado: botão direito na barra liga.

Prova: `test/ensaio-git.cjs` (o comando está no começo do arquivo).

## Foco

O botão Foco da barra abre um cronômetro de 25 ou 50 minutos, com pausa. Os anéis sobem com o tempo que passou, e só o anel de agora é vermelho. Enquanto corre, a barra mostra os minutos que faltam; no fim, o Windows avisa. Fechar e reabrir o Tyrell não interrompe a contagem.

## Uso do Claude na barra

Um gráfico só, com a sessão de 5 horas em laranja e a semana em ciano. A largura é a janela inteira, do começo até zerar, para as duas caberem no mesmo eixo. A linha cheia é o que já foi usado, o tracejado mostra onde termina se o ritmo médio continuar, e a linha vermelha no alto é o limite. Na barra fica a versão pequena; um clique abre a grande, com as horas de zerar. O caminho da linha é guardado a cada resposta do Claude; antes da primeira leitura da janela, é uma reta desde o zero. Ao lado, `5H 23%` e `SEM 64›138%`: a projeção só aparece em número, e em vermelho, quando passa de 100%. Não há projeção no primeiro décimo da janela.

Os números vêm do próprio Claude Code. No `settings.json` dele, ponha `"statusLine": { "type": "command", "command": "node C:/caminho/tyrell/scripts/linha-claude.cjs" }`. Se já existe uma linha de status, escreva o comando dela depois do `.cjs`, e ela continua aparecendo. Só atualizam enquanto há um Claude aberto no terminal.

## Agenda

O servidor da agenda não faz parte deste repositório. O Tyrell só conversa com uma API; quem quiser os quadros Agenda e Lista precisa ter um servidor com estas rotas:

- `GET /api/painel`: tudo o que o painel mostra. O formato está em `test/fixtures/painel-ensaio.json`.
- `POST /api/itens`, `DELETE /api/itens/:id`, `POST /api/itens/:id/feito` e `/reabrir`, `POST /api/lista/:id/feito` e `/reabrir`, `DELETE /api/lista/:id`.
- `POST /api/entrar`: recebe `{ codigo }` e devolve o cookie `sessao`.

O código que faz os pedidos é `app/modulos/agenda.js`. Para ver o painel com dados de exemplo, sem rede: `npm start -- --dados=../test/fixtures/painel-ensaio.json --a-vista=sim`.

## Mexer no projeto

- `app/`: o programa. `app/marca/`: logotipo, letreiro, origami, anéis, ícones e cores. `app/modulos/`: a agenda. `app/r/`: o perfil do console R.
- `scripts/`: a tela de bloqueio (`bloqueio.ps1`; `-Aplicar` também a troca), o cenário (`cenario.html` e `cenario.sh`), o ícone (`icone.py`) e a varredura.
- `previa/`: as telas desenhadas. `pesquisa_estetica.md`: as fontes da pesquisa visual.
- Testes: `npm test` e `npm run tipos`. As provas `test/ensaio-*.cjs` rodam no programa de verdade.
- Antes de um commit: `python -I -X utf8 scripts/varredura.py` confere se a chave da agenda não está indo junto. Ela procura também cada expressão de `pessoal/termos.txt`, uma pasta que o git ignora.

## Licença

Código e imagens: [MIT](LICENSE). Projeto de fã, sem vínculo com os donos de Blade Runner e Akira; os nomes são deles. Nenhuma imagem dos filmes vem no repositório.
