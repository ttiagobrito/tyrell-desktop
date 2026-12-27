# Imagem da tela de bloqueio com a marca Tyrell.
#   .\bloqueio.ps1            gera %LOCALAPPDATA%\tyrell\bloqueio.png no tamanho da tela
#   .\bloqueio.ps1 -Aplicar   também guarda a imagem atual e troca pela nova
# Se o Windows recusar a troca, a imagem fica pronta para escolher em
# Configurações > Personalização > Tela de bloqueio.
param([switch]$Aplicar)
$ErrorActionPreference = 'Stop'
$pasta = Join-Path $env:LOCALAPPDATA 'tyrell'
$saida = Join-Path $pasta 'bloqueio.png'
New-Item -ItemType Directory -Force $pasta | Out-Null

$tela = Get-CimInstance Win32_VideoController | Where-Object CurrentHorizontalResolution | Select-Object -First 1
$w = [int]$tela.CurrentHorizontalResolution; $h = [int]$tela.CurrentVerticalResolution
$edge = Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'
$pagina = ([Uri](Join-Path $PSScriptRoot '..\app\marca\bloqueio.html' | Resolve-Path).Path).AbsoluteUri
$perfil = Join-Path $env:TEMP "tyrell-bloqueio-$PID"
$antes = if (Test-Path $saida) { (Get-Item $saida).LastWriteTime } else { [datetime]::MinValue }
$p = Start-Process $edge -PassThru -ArgumentList '--headless', '--disable-gpu', "--user-data-dir=`"$perfil`"", "--window-size=$([math]::Round($w / 1.5)),$([math]::Round($h / 1.5))", '--force-device-scale-factor=1.5', '--hide-scrollbars', "--screenshot=`"$saida`"", $pagina
if (-not $p.WaitForExit(40000)) { $p.Kill(); throw 'O Edge demorou demais para gerar a imagem.' }
if (-not (Test-Path $saida) -or (Get-Item $saida).LastWriteTime -le $antes) { throw 'A imagem não foi gerada.' }
Write-Output "Imagem pronta: $saida ($w x $h)"
if (-not $Aplicar) { return }

# Guarda a de agora uma vez só: uma segunda troca não pode apagar a original.
$copia = Join-Path $pasta 'bloqueio-antes.jpg'
# As chamadas abaixo são do Windows moderno: só o PowerShell 5.1 as carrega direto.
$troca = @'
param($Nova, $Copia)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.System.UserProfile.LockScreen, Windows.System.UserProfile, ContentType = WindowsRuntime]
[void][Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$ext = [System.WindowsRuntimeSystemExtensions].GetMethods()
function Esperar($op, $tipo) {
  $m = $ext | Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
  $t = $m.MakeGenericMethod($tipo).Invoke($null, @($op)); $t.Wait(); $t.Result
}
if (-not (Test-Path $Copia)) {
  $s = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead([Windows.System.UserProfile.LockScreen]::GetImageStream())
  $f = [IO.File]::Create($Copia); $s.CopyTo($f); $f.Close(); $s.Close()
}
if ((Get-Item $Copia).Length -lt 1000) { Remove-Item $Copia; throw 'Não consegui guardar a imagem atual; nada foi trocado.' }
$arq = Esperar ([Windows.Storage.StorageFile]::GetFileFromPathAsync($Nova)) ([Windows.Storage.StorageFile])
$a = [Windows.System.UserProfile.LockScreen]::SetImageFileAsync($arq)
$m = $ext | Where-Object { $_.Name -eq 'AsTask' -and -not $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 } | Select-Object -First 1
$m.Invoke($null, @($a)).Wait()
'@
$tmp = Join-Path $env:TEMP "tyrell-bloqueio-$PID.ps1"
Set-Content $tmp $troca -Encoding utf8BOM
try {
  & "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File $tmp -Nova $saida -Copia $copia
  if ($LASTEXITCODE) { throw "O Windows recusou a troca. Escolha a imagem nas Configurações: $saida" }
  Write-Output "Trocada. A anterior está em $copia"
} finally { Remove-Item $tmp -ErrorAction SilentlyContinue }
