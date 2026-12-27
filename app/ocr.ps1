# Texto de um PDF digitalizado, com o leitor de texto que vem no Windows. Nada e
# instalado e nada sai do PC. Precisa do Windows PowerShell 5.1 (powershell.exe).
# Escreve uma linha por pagina: {"p": numero, "t": "texto com \n no fim de cada linha"}
param([Parameter(Mandatory)][string]$Arquivo, [int]$Inicio = 1, [int]$Fim = 0, [string]$Idioma = '')
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
[void][Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime]
[void][Windows.Data.Pdf.PdfPageRenderOptions, Windows.Data.Pdf, ContentType = WindowsRuntime]
[void][Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
[void][Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
[void][Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics, ContentType = WindowsRuntime]
[void][Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
[void][Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]

$metodos = [System.WindowsRuntimeSystemExtensions].GetMethods()
$comRetorno = ($metodos | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
$semRetorno = ($metodos | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0]
function Wait-Valor($operacao, [type]$tipo) { $t = $comRetorno.MakeGenericMethod($tipo).Invoke($null, @($operacao)); $t.Wait(); $t.Result }
function Wait-Acao($operacao) { $semRetorno.Invoke($null, @($operacao)).Wait() }

$leitor = if ($Idioma) { [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage((New-Object Windows.Globalization.Language $Idioma)) } else { [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() }
if (-not $leitor) { exit 2 }
$maximo = [Windows.Media.Ocr.OcrEngine]::MaxImageDimension
$origem = Wait-Valor ([Windows.Storage.StorageFile]::GetFileFromPathAsync($Arquivo)) ([Windows.Storage.StorageFile])
$pdf = Wait-Valor ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($origem)) ([Windows.Data.Pdf.PdfDocument])
$ultima = if ($Fim -gt 0) { [Math]::Min($Fim, $pdf.PageCount) } else { $pdf.PageCount }

for ($n = $Inicio; $n -le $ultima; $n++) {
  $texto = ''
  try {
    $pagina = $pdf.GetPage($n - 1)
    $fluxo = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
    # Uns 220 pontos por polegada numa folha comum: menos que isso, erra mais; mais, so demora.
    $maior = [Math]::Max($pagina.Size.Width, $pagina.Size.Height)
    $escala = [Math]::Min(2400 / $maior, $maximo / $maior)
    $opcoes = New-Object Windows.Data.Pdf.PdfPageRenderOptions
    $opcoes.DestinationWidth = [uint32]($pagina.Size.Width * $escala)
    $opcoes.DestinationHeight = [uint32]($pagina.Size.Height * $escala)
    Wait-Acao ($pagina.RenderToStreamAsync($fluxo, $opcoes))
    $decodifica = Wait-Valor ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($fluxo)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $imagem = Wait-Valor ($decodifica.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $lido = Wait-Valor ($leitor.RecognizeAsync($imagem)) ([Windows.Media.Ocr.OcrResult])
    $texto = ($lido.Lines | ForEach-Object { $_.Text }) -join "`n"
    $imagem.Dispose(); $fluxo.Dispose(); $pagina.Dispose()
  } catch { $texto = '' }
  [Console]::Out.WriteLine((ConvertTo-Json -Compress @{ p = $n; t = [string]$texto }))
}
