<#
  Instala os secrets do R2 no projeto Pages "asharflutes", nos dois ambientes,
  SEM que o valor apareca no historico do terminal, na conversa ou no repositorio.

  Uso (no seu terminal, com o Wrangler ja autenticado):
    pwsh -File scripts\set-r2-secrets.ps1

  Os valores sao pedidos interativamente, com entrada mascarada, e escritos
  direto na entrada padrao do Wrangler (bytes exatos, sem pipe).
#>
$ErrorActionPreference = 'Stop'

$raiz = 'C:\ASHAR INFRA\sites\asharflutes'

function Converte-Segredo([securestring]$seguro) {
  return [System.Net.NetworkCredential]::new('', $seguro).Password
}

Write-Host ''
Write-Host 'Credenciais da API do R2 (bucket asharflutes-videos)'
Write-Host 'Token criado em: R2 -> Manage R2 API Tokens -> Object Read & Write,'
Write-Host 'restrito ao bucket asharflutes-videos.'
Write-Host ''

$id = Converte-Segredo (Read-Host 'R2 Access Key ID' -AsSecureString)
$seg = Converte-Segredo (Read-Host 'R2 Secret Access Key' -AsSecureString)

function Grava-Secret([string]$nome, [string]$valor, [string]$ambiente) {
  $psi = [System.Diagnostics.ProcessStartInfo]::new()
  $psi.FileName = 'node'
  $psi.Arguments = "`"$raiz\node_modules\wrangler\bin\wrangler.js`" pages secret put $nome --project-name asharflutes --env $ambiente"
  $psi.WorkingDirectory = $raiz
  $psi.UseShellExecute = $false
  $psi.RedirectStandardInput = $true
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.StandardInputEncoding = [System.Text.UTF8Encoding]::new($false)

  $proc = [System.Diagnostics.Process]::Start($psi)
  $proc.StandardInput.Write($valor)
  $proc.StandardInput.Close()
  $proc.WaitForExit()

  if ($proc.ExitCode -eq 0) {
    Write-Host "  OK  $nome / $ambiente"
  } else {
    Write-Host "  FALHOU  $nome / $ambiente (exit $($proc.ExitCode))"
    Write-Host $proc.StandardError.ReadToEnd()
  }
}

foreach ($ambiente in @('preview', 'production')) {
  Grava-Secret 'R2_ACCESS_KEY_ID' $id $ambiente
  Grava-Secret 'R2_SECRET_ACCESS_KEY' $seg $ambiente
}

Write-Host ''
Write-Host 'Conferindo o que esta cadastrado (apenas nomes):'
& "$raiz\node_modules\.bin\wrangler.cmd" pages secret list --project-name asharflutes --env preview --cwd $raiz
& "$raiz\node_modules\.bin\wrangler.cmd" pages secret list --project-name asharflutes --env production --cwd $raiz
