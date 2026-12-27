# Perfil do console R do Tyrell. Entra pela variável R_PROFILE, só nesse console:
# o RStudio e o Rscript continuam como estão. O .Rprofile do projeto roda depois.
local({
  padrao <- file.path(R.home("etc"), "Rprofile.site")
  if (file.exists(padrao)) try(sys.source(padrao, envir = baseenv()))

  pasta <- Sys.getenv("TYRELL_GRAFICOS")
  script <- Sys.getenv("TYRELL_SCRIPT")
  # Um Rscript ou um processo paralelo aberto daqui não herda nada disto.
  Sys.unsetenv(c("R_PROFILE", "TYRELL_GRAFICOS", "TYRELL_SCRIPT"))

  largura <- 8
  altura <- 5.5
  meu <- NULL       # o dispositivo do Tyrell, quando está aberto
  pagina <- 0L
  gravado <- NULL   # o último desenho gravado
  ocupado <- FALSE

  # O Tyrell anota aqui quantas colunas o console tem; o R sozinho fica em 80.
  medir <- function() {
    n <- tryCatch(suppressWarnings(as.integer(readLines(file.path(pasta, "colunas"), n = 1L, warn = FALSE))), error = function(e) NA)
    if (length(n) == 1L && !is.na(n) && n != getOption("width")) options(width = max(20L, min(500L, n)))
  }

  imagem <- function(arquivo) {
    if (requireNamespace("ragg", quietly = TRUE)) {
      ragg::agg_png(arquivo, width = largura, height = altura, units = "in", res = 192)
    } else {
      grDevices::png(arquivo, width = largura, height = altura, units = "in", res = 192)
    }
  }
  abrir <- function(...) {
    imagem(tempfile(fileext = ".png"))
    grDevices::dev.control(displaylist = "enable")
    meu <<- grDevices::dev.cur()
  }
  no_meu <- function() !is.null(meu) && identical(grDevices::dev.cur(), meu)

  # Grava a página atual. Refeita com lines() ou legend(), fica no mesmo arquivo.
  salvar <- function() {
    if (ocupado || !no_meu()) return(invisible())
    ocupado <<- TRUE
    on.exit(ocupado <<- FALSE)
    desenho <- tryCatch(grDevices::recordPlot(), error = function(e) NULL)
    if (is.null(desenho) || !length(desenho[[1]]) || identical(desenho[[1]], gravado)) return(invisible())
    destino <- file.path(pasta, sprintf("%04d.png", pagina))
    parcial <- file.path(pasta, "parcial.tmp")
    tryCatch({
      imagem(parcial)
      tryCatch(grDevices::replayPlot(desenho), finally = {
        grDevices::dev.off()
        grDevices::dev.set(meu)
      })
      if (!suppressWarnings(file.rename(parcial, destino))) file.copy(parcial, destino, overwrite = TRUE)
      gravado <<- desenho[[1]]
    }, error = function(e) message("[Tyrell] gráfico não gravado: ", conditionMessage(e)))
    invisible()
  }
  virar <- function() {
    if (ocupado || !(grDevices::dev.cur() == 1L || no_meu())) return(invisible())
    salvar()
    pagina <<- pagina + 1L
    gravado <<- NULL
    invisible()
  }

  if (nzchar(pasta)) {
    medir()
    options(device = abrir)
    # Com par(mfrow) ou layout(), só vira a página quando ela enche.
    setHook("before.plot.new", function(...) if (grDevices::dev.cur() == 1L || (no_meu() && graphics::par("page"))) virar(), "append")
    setHook("before.grid.newpage", function(...) virar(), "append")
    addTaskCallback(function(...) {
      salvar()
      medir()
      TRUE
    }, name = "tyrell")
  }

  rodar <- function(arquivo = script) {
    if (!nzchar(arquivo)) stop("diga qual script: rodar(\"R/01_dados.R\")", call. = FALSE)
    if (nzchar(pasta)) medir()
    cat("\033[33m", basename(arquivo), "\033[0m em ", getwd(), "\n", sep = "")
    on.exit(salvar())
    inicio <- proc.time()[["elapsed"]]
    source(arquivo, encoding = "UTF-8", echo = FALSE, print.eval = TRUE)
    cat("\033[33mfim\033[0m, ", format(round(proc.time()[["elapsed"]] - inicio, 1), decimal.mark = ","), " s\n", sep = "")
    invisible()
  }
  ferramentas <- new.env()
  ferramentas$rodar <- rodar
  attach(ferramentas, name = "tyrell", warn.conflicts = FALSE)
})
