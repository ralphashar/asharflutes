<#
  Go-live do site asharflutes (Cloudflare Pages) — 2026-12-10.

  Rodar uma etapa por vez, nesta ordem:

    1) .\scripts\go-live.ps1 -Etapa config     prepara as variaveis por ambiente
    2) (instalar as credenciais de producao no painel / pelo script abaixo)
    3) .\scripts\go-live.ps1 -Etapa publicar   publica em producao
    4) .\scripts\go-live.ps1 -Etapa verificar  imprime a lista de conferencia

  **Por que as variaveis de ambiente sao instaladas por ambiente**

  O `wrangler.toml` e um arquivo so, e o `[vars]` dele vale para TODOS os
  ambientes que aquele deploy publica. Por isso `ASAAS_ENVIRONMENT` e
  `ASAAS_BILLING_TYPES` nao podem ficar no arquivo: em producao precisam ser
  `production` / `PIX,CREDIT_CARD`, e na homologacao `sandbox` / `CREDIT_CARD`
  (o sandbox do Asaas recusa Pix). A solucao: cada ambiente recebe os seus
  valores por `wrangler pages secret put --env <preview|production>`, e o
  arquivo so mantem o que e igual nos dois.

  **Lembrete**: o Pages congela as variaveis no deploy. Depois de instalar
  qualquer valor, e preciso republicar para ele valer.

  Este script NAO publica nada sozinho: cada etapa e explicita.
#>
param(
  [ValidateSet('config', 'publicar', 'verificar')]
  [string]$Etapa = 'verificar',

  # Ambientes a preparar na etapa 'config'.
  [string[]]$Ambientes = @('preview', 'production'),

  # Pula a etapa 4 (credenciais de producao) — util para preparar o ambiente
  # antes de as credenciais existirem.
  [switch]$SemCredenciais
)

$ErrorActionPreference = 'Stop'

$raiz = 'C:\ASHAR INFRA\sites\asharflutes'
$toml = Join-Path $raiz 'wrangler.toml'
$projeto = 'asharflutes'

# Variaveis que diferem entre homologacao e producao.
$POR_AMBIENTE = @{
  preview = @{
    ASAAS_ENVIRONMENT    = 'sandbox'
    ASAAS_BILLING_TYPES  = 'CREDIT_CARD'
    ACCESS_GATE          = 'on'
  }
  production = @{
    ASAAS_ENVIRONMENT    = 'production'
    ASAAS_BILLING_TYPES  = 'PIX,CREDIT_CARD'
    ACCESS_GATE          = 'off'
  }
}

# Variaveis que NAO podem ficar no [vars] do wrangler.toml.
$POR_AMBIENTE_NAMES = @('ASAAS_ENVIRONMENT', 'ASAAS_BILLING_TYPES', 'ACCESS_GATE')

# Segredos que so existem em producao (o usuario digita; nunca ficam no repo).
$SEGREDOS_PRODUCAO = @(
  @{ Nome = 'STRIPE_SECRET_KEY';      Ajuda = 'Chave secreta LIVE da Stripe (sk_live_...)' },
  @{ Nome = 'STRIPE_WEBHOOK_SECRET'; Ajuda = 'Segredo de assinatura do endpoint LIVE (whsec_...)' },
  @{ Nome = 'ASAAS_ACCESS_TOKEN';     Ajuda = 'Chave de API de PRODUCAO do Asaas' },
  @{ Nome = 'ASAAS_WEBHOOK_TOKEN';    Ajuda = 'Token do webhook de PRODUCAO do Asaas' },
  @{ Nome = 'EMAIL_SENDING_TOKEN';    Ajuda = 'Token da conta com a permissao Email Sending: Edit' }
)

function Grava-Secret([string]$nome, [string]$valor, [string]$ambiente) {
  $psi = [System.Diagnostics.ProcessStartInfo]::new()
  $psi.FileName = 'node'
  $psi.Arguments = "`"$raiz\node_modules\wrangler\bin\wrangler.js`" pages secret put $nome --project-name $projeto --env $ambiente"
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

function Converte-Segredo([securestring]$seguro) {
  return [System.Net.NetworkCredential]::new('', $seguro).Password
}

# ---------------------------------------------------------------- etapa config
if ($Etapa -eq 'config') {
  Write-Host ''
  Write-Host '1) Backup do wrangler.toml'
  $destino = Join-Path $raiz '.backups'
  New-Item -ItemType Directory -Force -Path $destino | Out-Null
  $marca = Get-Date -Format 'yyyyMMdd-HHmmss'
  $copia = Join-Path $destino "wrangler.toml.$marca.bak"
  Copy-Item $toml $copia
  Write-Host "  backup: $copia"

  Write-Host ''
  Write-Host '2) Tirando do [vars] as variaveis que diferem por ambiente'
  $texto = Get-Content $toml -Raw
  foreach ($nome in $POR_AMBIENTE_NAMES) {
    $antes = $texto
    $texto = [regex]::Replace($texto, "(?m)^$nome\s*=\s*.*\r?\n", '')
    if ($texto -ne $antes) { Write-Host "  removido do arquivo: $nome" }
  }
  Set-Content -Path $toml -Value $texto -Encoding utf8 -NoNewline

  Write-Host ''
  Write-Host '3) Valores por ambiente (pages secret put)'
  foreach ($ambiente in $Ambientes) {
    Write-Host "  -- $ambiente"
    foreach ($nome in $POR_AMBIENTE_NAMES) {
      Grava-Secret $nome $POR_AMBIENTE[$ambiente][$nome] $ambiente
    }
  }

  Write-Host ''
  Write-Host '4) Credenciais de producao (digite agora; nao vao para o repo)'
  if ($SemCredenciais) {
    Write-Host '  pulado (-SemCredenciais). Rode de novo sem a opcao quando tiver as chaves.'
  }
  foreach ($segredo in $SEGREDOS_PRODUCAO) {
    if ($Ambientes -notcontains 'production') { continue }
    if ($SemCredenciais) { continue }
    Write-Host "  - $($segredo.Ajuda)"
    $valor = Converte-Segredo (Read-Host "    $($segredo.Nome)" -AsSecureString)
    if (-not $valor) { Write-Host "    vazio: pulado"; continue }
    Grava-Secret $segredo.Nome $valor 'production'
  }

  Write-Host ''
  Write-Host 'Lembrete: as variaveis so valem no proximo deploy. Rode -Etapa publicar.'
  exit 0
}

# -------------------------------------------------------------- etapa publicar
if ($Etapa -eq 'publicar') {
  Write-Host ''
  Write-Host 'Publicando em PRODUCAO (branch main).'

  $resposta = Read-Host 'Confirmar a publicacao em producao? digite PRODUCAO para continuar'
  if ($resposta -ne 'PRODUCAO') {
    Write-Host 'Cancelado. Nada foi publicado.'
    exit 0
  }

  & (Join-Path $raiz 'scripts\build-staging.ps1') | Out-Null
  Write-Host '  staging pronto'

  & "$raiz\node_modules\.bin\wrangler.cmd" pages deploy '.publish/staging' --cwd $raiz --project-name $projeto --branch main --commit-dirty=true
  if ($LASTEXITCODE -ne 0) { Write-Host 'Falha no deploy.'; exit $LASTEXITCODE }

  Write-Host ''
  Write-Host 'Publicado. Confira o dominio e os webhooks na etapa verificar.'
  exit 0
}

# ------------------------------------------------------------ etapa verificar
Write-Host ''
Write-Host 'Lista de conferencia do go-live'
Write-Host ''
Write-Host 'DOMINIO'
Write-Host '  [ ] asharflutes.com registrado como dominio personalizado do Pages'
Write-Host '  [ ] www.asharflutes.com apontando para o Pages'
Write-Host '  [ ] redirect do apex removido (hoje manda para flautanativa.com/en/)'
Write-Host '      no Cloudflare: Rules > Redirect Rules > a regra que aponta o apex'
Write-Host ''
Write-Host 'STRIPE (conta live — e separada da conta sandbox)'
Write-Host '  [ ] STRIPE_SECRET_KEY (sk_live_...) instalado em producao'
Write-Host '  [ ] endpoint de webhook LIVE criado, apontando para https://asharflutes.com/api/webhook/stripe'
Write-Host '  [ ] eventos inscritos: v1.checkout.session.completed e v1.checkout.session.expired'
Write-Host '  [ ] STRIPE_WEBHOOK_SECRET (whsec_...) instalado em producao'
Write-Host ''
Write-Host 'ASAAS (conta de producao)'
Write-Host '  [ ] ASAAS_ACCESS_TOKEN e ASAAS_WEBHOOK_TOKEN de producao instalados'
Write-Host '  [ ] ASAAS_ENVIRONMENT=production e ASAAS_BILLING_TYPES=PIX,CREDIT_CARD'
Write-Host '  [ ] webhook de producao criado, apontando para https://asharflutes.com/api/webhook/asaas'
Write-Host '  [ ] eventos: CHECKOUT_PAID, CHECKOUT_CANCELED, CHECKOUT_EXPIRED e os de cobranca'
Write-Host '  [ ] asharflutes.com cadastrado na conta (para o retorno automatico ao /pedido)'
Write-Host '  [ ] chave Pix cadastrada na conta de producao'
Write-Host ''
Write-Host 'E-MAIL'
Write-Host '  [ ] EMAIL_SENDING_TOKEN instalado em producao'
Write-Host '  [ ] asharflutes.com onboarded em Email Sending (feito em 2026-12-10)'
Write-Host ''
Write-Host 'SITE'
Write-Host '  [ ] ACCESS_GATE=off em producao (o portao fica ligado so na homologacao)'
Write-Host '  [ ] pecas reais cadastradas no painel (preco em BRL, 5 idiomas, video)'
Write-Host '  [ ] ADMIN_KEY de producao — troque se quiser uma chave diferente da homologacao'
Write-Host ''
Write-Host 'DEPOIS DE PUBLICAR'
Write-Host '  [ ] GET /robots.txt responde Allow: / (se ha peca no catalogo)'
Write-Host '  [ ] uma compra de teste ponta a ponta, em USD/EUR e em BRL'
Write-Host '  [ ] o e-mail do atelie e a confirmacao do comprador chegaram'
Write-Host ''
Write-Host 'ROLLBACK: trocar ACCESS_GATE para on e republicar devolve o site ao portao.'
