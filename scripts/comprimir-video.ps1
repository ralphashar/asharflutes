<#
  Comprime um video para o tamanho certo de web (antes de subir no painel).

  Por que existe: um video de 186 MB funciona, mas pesa no primeiro carregamento
  e consome os dados moveis do cliente. Para uma demonstracao acustica, 1080p em
  H.264 a ~4 Mbps fica em torno de 15-25 MB por minuto, sem perda perceptivel.

  O ffmpeg e' a ferramenta certa aqui: roda na propria maquina, nao custa nada e
  nao envia o video para servico nenhum. A Cloudflare nao transcodifica o que
  esta no R2 — o arquivo que voce sobe e' o arquivo que o cliente baixa.

  Uso:
    pwsh -File scripts\comprimir-video.ps1 -Entrada "D:\video.mp4"
    pwsh -File scripts\comprimir-video.ps1 -Entrada "D:\video.mp4" -Altura 720
    pwsh -File scripts\comprimir-video.ps1 -Entrada "D:\video.mp4" -Saida "D:\video-web.mp4"

  O padrao (1080p) e' o recomendado. -Altura 720 gera um arquivo ainda menor,
  util para conexoes lentas.
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$Entrada,

  # Arquivo de saida. Sem ele: "<nome>-web.mp4" ao lado do original.
  [string]$Saida,

  # Altura maxima em pixels (a largura acompanha, mantendo a proporcao).
  [ValidateSet(720, 1080)]
  [int]$Altura = 1080,

  # Qualidade: menor = arquivo maior e mais fiel. 23 e' o equilibrio usual.
  [ValidateSet(20, 22, 23, 25, 28)]
  [int]$Crf = 23,

  # Bitrate do audio em kbps. 192k e' o padrao para nao sacrificar a flauta.
  [ValidateSet(128, 192, 256, 320)]
  [int]$AudioBitrate = 192
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path -LiteralPath $Entrada)) {
  throw "Arquivo nao encontrado: $Entrada"
}

$ffmpeg = (Get-Command ffmpeg -ErrorAction SilentlyContinue)
if (-not $ffmpeg) {
  throw 'ffmpeg nao encontrado no PATH. Instale com: winget install Gyan.FFmpeg'
}
$origem = Get-Item -LiteralPath $Entrada
if (-not $Saida) {
  $Saida = Join-Path $origem.DirectoryName ("{0}-web.mp4" -f $origem.BaseName)
}
if ($Saida -eq $origem.FullName) {
  throw 'A saida nao pode ser o proprio arquivo de entrada.'
}

# 1080p: limita a altura sem estourar a largura em video vertical (9:16).
$filtro = "scale=-2:'min($Altura,ih)'"

# ---- Audio: a flauta e' o produto, entao nao se economiza aqui --------------
# Le o codec e o bitrate do audio original. Se ja for AAC e o bitrate for menor
# ou igual ao alvo, o audio e COPIADO sem recodificar: recodificar AAC em AAC
# so acrescenta perda (geracao dupla), sem ganho nenhum de tamanho.
$ffprobe = (Get-Command ffprobe -ErrorAction SilentlyContinue)
$audioCodec = ''
$audioKbps = 0
if ($ffprobe) {
  $info = & $ffprobe.Source -v error -select_streams a:0 -show_entries stream=codec_name,bit_rate `
    -of default=noprint_wrappers=1 $origem.FullName 2>$null
  foreach ($linha in $info) {
    if ($linha -match '^codec_name=(.+)$') { $audioCodec = $Matches[1].Trim() }
    if ($linha -match '^bit_rate=(\d+)$') { $audioKbps = [math]::Round([int]$Matches[1] / 1000) }
  }
}

$copiarAudio = ($audioCodec -eq 'aac') -and ($audioKbps -gt 0) -and ($audioKbps -le $AudioBitrate)

Write-Host ''
Write-Host "Entrada: $($origem.FullName)"
Write-Host ("Tamanho: {0:N1} MB" -f ($origem.Length / 1MB))
Write-Host "Saida:   $Saida"
Write-Host "Alvo:    ${Altura}p, CRF $Crf"
if ($audioCodec) {
  $rotulo = if ($copiarAudio) { "copiado sem recodificar ($audioCodec ${audioKbps}k) — zero perda" }
            else { "AAC ${AudioBitrate}k (original: $audioCodec $(if ($audioKbps) { "${audioKbps}k" } else { 'bitrate variavel' }))" }
  Write-Host "Audio:   $rotulo"
} else {
  Write-Host "Audio:   AAC ${AudioBitrate}k"
}
Write-Host ''
Write-Host 'Comprimindo (pode levar alguns minutos)...'

$argumentos = @(
  '-hide_banner', '-loglevel', 'error',
  '-i', $origem.FullName,
  '-vf', $filtro,
  '-c:v', 'libx264',
  '-preset', 'slow',
  '-crf', "$Crf",
  '-profile:v', 'high',
  '-pix_fmt', 'yuv420p',        # compatibilidade com qualquer navegador
  '-movflags', '+faststart'     # o navegador comeca a tocar antes de baixar tudo
)

if ($copiarAudio) {
  $argumentos += @('-c:a', 'copy')
} else {
  $argumentos += @('-c:a', 'aac', '-b:a', "${AudioBitrate}k", '-ac', '2')
}

$argumentos += @('-y', $Saida)

& $ffmpeg.Source @argumentos
if ($LASTEXITCODE -ne 0) {
  throw "ffmpeg falhou (exit $LASTEXITCODE)."
}

$novo = Get-Item -LiteralPath $Saida
$reducao = (1 - ($novo.Length / $origem.Length)) * 100

Write-Host ''
Write-Host ("Novo tamanho: {0:N1} MB ({1:N0}% menor)" -f ($novo.Length / 1MB), $reducao)
Write-Host ''
Write-Host 'Agora suba este arquivo no painel (Enviar video). A capa e extraida do proprio video.'
