<#
  Instala o secret do Cloudflare Email Sending no projeto Pages "asharflutes".

  O aviso de venda usa a REST API do Email Sending
  (POST /accounts/{id}/email/sending/send). O Pages NAO aceita o binding
  `send_email`, entao o caminho e a API por HTTPS, com um token da conta que
  tenha a permissao "Email Sending: Edit".

  O valor e pedido interativamente, com entrada mascarada, e gravado direto na
  entrada padrao do Wrangler (bytes exatos, sem pipe, sem historico).

  Antes de rodar, do lado do Cloudflare:
    1. Compute > Email Service > Email Sending > Onboard Domain
       (para o dominio de EMAIL_FROM — a Cloudflare cria os registros de
       MX/SPF em cf-bounce.<dominio>, o DKIM e o DMARC);
    2. verificar o destinatario (EMAIL_TO) como "destination address" da conta
       — no plano Free so se envia para enderecos verificados;
    3. criar o token da conta com a permissao "Email Sending: Edit".

  Uso:
    pwsh -File scripts\set-email-token.ps1                      # so o preview
    pwsh -File scripts\set-email-token.ps1 -Environments preview,production

  Depois de rodar: LIGAR `EMAIL_SENDING_ENABLED = "on"` no wrangler.toml e
  REPUBLICAR. O Pages congela as variaveis de ambiente no momento do deploy,
  entao um secret novo so chega a Function apos um novo `wrangler pages deploy`.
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
Write-Host 'Aviso de venda por e-mail (Cloudflare Email Sending)'
Write-Host '  - EMAIL_SENDING_TOKEN: token da conta com a permissao "Email Sending: Edit"'
Write-Host ''
Write-Host "Ambientes alvo: $($Environments -join ', ')"
Write-Host ''

$token = Converte-Segredo (Read-Host 'EMAIL_SENDING_TOKEN' -AsSecureString)
if (-not $token) {
  Write-Host 'Token vazio: nada foi gravado.'
  exit 1
}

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
  Grava-Secret 'EMAIL_SENDING_TOKEN' $token $ambiente
}

Write-Host ''
Write-Host 'Conferindo o que esta cadastrado (apenas nomes):'
foreach ($ambiente in $Environments) {
  Write-Host "  -- $ambiente"
  & "$raiz\node_modules\.bin\wrangler.cmd" pages secret list --project-name asharflutes --env $ambiente --cwd $raiz |
    Select-String -Pattern 'EMAIL|STRIPE|ASAAS|ADMIN_KEY' | ForEach-Object { $_.ToString().Trim() }
}

Write-Host ''
Write-Host 'Falta LIGAR o aviso e REPUBLICAR:'
Write-Host '  1. wrangler.toml: EMAIL_SENDING_ENABLED = "on"'
Write-Host '  2. scripts\build-staging.ps1'
Write-Host '  3. wrangler pages deploy .publish\staging --branch homologacao --commit-dirty=true'
Write-Host '  4. no painel, "Enviar e-mail de teste"'
