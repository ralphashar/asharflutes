<#
  Instala os secrets da Stripe no projeto Pages "asharflutes".
  Os valores sao pedidos interativamente, com entrada mascarada, e gravados
  direto na entrada padrao do Wrangler (bytes exatos, sem pipe, sem historico).

  Uso:
    pwsh -File scripts\set-stripe-secrets.ps1                      # so o preview
    pwsh -File scripts\set-stripe-secrets.ps1 -Environments preview,production

  Observacao importante: a chave de teste (sk_test_) e o segredo de webhook de
  teste (whsec_...) valem para o PREVIEW. A producao precisa das chaves de
  modo ao vivo (sk_live_ / whsec_ do endpoint ao vivo), que so devem ser
  cadastradas no go-live.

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
Write-Host 'Chaves da Stripe'
Write-Host '  - STRIPE_SECRET_KEY    : a chave secreta do modo em que voce esta (sk_test_ ou sk_live_)'
Write-Host '  - STRIPE_WEBHOOK_SECRET: o segredo do endpoint de webhook (whsec_...)'
Write-Host ''
Write-Host "Ambientes alvo: $($Environments -join ', ')"
Write-Host ''

$id = Converte-Segredo (Read-Host 'STRIPE_SECRET_KEY (sk_test_...)' -AsSecureString)
$seg = Converte-Segredo (Read-Host 'STRIPE_WEBHOOK_SECRET (whsec_...)' -AsSecureString)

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
  Grava-Secret 'STRIPE_SECRET_KEY' $id $ambiente
  Grava-Secret 'STRIPE_WEBHOOK_SECRET' $seg $ambiente
}

Write-Host ''
Write-Host 'Conferindo o que esta cadastrado (apenas nomes):'
foreach ($ambiente in $Environments) {
  Write-Host "  -- $ambiente"
  & "$raiz\node_modules\.bin\wrangler.cmd" pages secret list --project-name asharflutes --env $ambiente --cwd $raiz |
    Select-String -Pattern 'STRIPE|ADMIN_KEY|R2_' | ForEach-Object { $_.ToString().Trim() }
}

Write-Host ''
Write-Host 'Falta REPUBLICAR para as variaveis chegarem a Function:'
Write-Host "  wrangler pages deploy .publish\staging --cwd `"$raiz`" --project-name asharflutes --branch homologacao --commit-dirty=true"
