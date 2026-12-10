<#
  Instala os secrets do Asaas no projeto Pages "asharflutes".
  Os valores sao pedidos interativamente, com entrada mascarada, e gravados
  direto na entrada padrao do Wrangler (bytes exatos, sem pipe, sem historico).

  Uso:
    pwsh -File scripts\set-asaas-secrets.ps1                        # so o preview
    pwsh -File scripts\set-asaas-secrets.ps1 -Environments preview,production

  O que e preciso:
    - ASAAS_ACCESS_TOKEN     : chave de API da conta (sandbox.asaas.com -> Chave de API)
    - ASAAS_WEBHOOK_TOKEN    : o token definido no endpoint de webhook do painel do Asaas

  Depois de rodar: REPUBLICAR. O Pages congela as variaveis de ambiente no
  momento do deploy, entao um secret novo so chega a Function apos um novo
  `wrangler pages deploy`.
#>
param(
  [string[]]$Environments = @('preview')
)

$ErrorActionPreference = 'Stop'

$raiz = 'C:\ASHAR INFRA\sites\asharflutes'

function Converte-Segredo([securestring]$seguro) {
  return [System.Net.NetworkCredential]::new('', $seguro).Password
}

Write-Host ''
Write-Host 'Chaves do Asaas'
Write-Host '  - ASAAS_ACCESS_TOKEN  : chave de API (sandbox.asaas.com -> Chave de API)'
Write-Host '  - ASAAS_WEBHOOK_TOKEN : token do endpoint de webhook (pode ser qualquer string forte)'
Write-Host ''
Write-Host "Ambientes alvo: $($Environments -join ', ')"
Write-Host ''

$api = Converte-Segredo (Read-Host 'ASAAS_ACCESS_TOKEN (chave de API)' -AsSecureString)
$hook = Converte-Segredo (Read-Host 'ASAAS_WEBHOOK_TOKEN (token do webhook)' -AsSecureString)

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

foreach ($ambiente in $Environments) {
  Grava-Secret 'ASAAS_ACCESS_TOKEN' $api $ambiente
  Grava-Secret 'ASAAS_WEBHOOK_TOKEN' $hook $ambiente
}

Write-Host ''
Write-Host 'Conferindo o que esta cadastrado (apenas nomes):'
foreach ($ambiente in $Environments) {
  Write-Host "  -- $ambiente"
  & "$raiz\node_modules\.bin\wrangler.cmd" pages secret list --project-name asharflutes --env $ambiente --cwd $raiz |
    Select-String -Pattern 'ASAAS|STRIPE|ADMIN_KEY|R2_' | ForEach-Object { $_.ToString().Trim() }
}

Write-Host ''
Write-Host 'Falta REPUBLICAR para as variaveis chegarem a Function:'
Write-Host "  wrangler pages deploy .publish\staging --cwd `"$raiz`" --project-name asharflutes --branch homologacao --commit-dirty=true"
