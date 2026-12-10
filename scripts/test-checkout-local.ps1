<#
  Teste local do checkout (Onda 2') — 2026-12-09.

  Exercita, contra o `wrangler pages dev` com D1 local:
    1. checkout com chave Stripe inválida  -> 502 e a peca volta a `available`;
    2. webhook `checkout.session.completed` assinado -> peca `sold`, pedido `paid`;
    3. reenvio do mesmo evento -> idempotente (nao vende duas vezes);
    4. assinatura invalida -> 400;
    5. webhook `checkout.session.expired` -> peca volta a `available`;
    6. pagamento de um pedido que nao detem a reserva -> nao vende e marca estorno.

  Pre-requisito: o dev rodando com
    -b STRIPE_SECRET_KEY=sk_test_fake_para_validacao
    -b STRIPE_WEBHOOK_SECRET=whsec_teste_local_asharflutes

  Uso: pwsh -File scripts\test-checkout-local.ps1
#>
$ErrorActionPreference = 'Stop'

$raiz = 'C:\ASHAR INFRA\sites\asharflutes'
$wrangler = "$raiz\node_modules\.bin\wrangler.cmd"
$base = 'http://127.0.0.1:8788'
$webhookSecret = 'whsec_teste_local_asharflutes'
$adminKey = (Get-Content 'C:\_ashar-segredos\asharflutes-admin.txt' -Raw).Trim()

function D1([string]$sql) {
  & $wrangler d1 execute DB --local --command $sql --cwd $raiz 2>&1 | Out-Null
}

function Consulta([string]$sql) {
  $out = & $wrangler d1 execute DB --local --command $sql --cwd $raiz 2>&1 | Out-String
  return $out
}

function Assina([string]$payload) {
  $ts = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
  $hmac = [System.Security.Cryptography.HMACSHA256]::new([System.Text.Encoding]::UTF8.GetBytes($webhookSecret))
  $sig = $hmac.ComputeHash([System.Text.Encoding]::UTF8.GetBytes("$ts.$payload"))
  $hex = -join ($sig | ForEach-Object { $_.ToString('x2') })
  return "t=$ts,v1=$hex"
}

function Post([string]$path, $body, $cookie) {
  $headers = @{}
  if ($cookie) { $headers['Cookie'] = $cookie }
  $r = Invoke-WebRequest -Uri "$base$path" -Method POST -Body ($body | ConvertTo-Json -Depth 6) `
    -ContentType 'application/json' -UseBasicParsing -TimeoutSec 30 -Headers $headers -SkipHttpErrorCheck
  return [pscustomobject]@{ status = [int]$r.StatusCode; body = [string]$r.Content }
}

# sessao do admin (o portao local esta desligado: ACCESS_GATE=off)
$login = Invoke-WebRequest -Uri "$base/admin/login" -Method POST -Body @{ key = $adminKey } -UseBasicParsing -TimeoutSec 20 -MaximumRedirection 0 -SkipHttpErrorCheck -ErrorAction SilentlyContinue
$cookie = (($login.Headers['Set-Cookie'] -join ' ') -split ';')[0]
if (-not $cookie) { throw 'login do admin falhou' }

$agora = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$fim = $agora + (30 * 60 * 1000)

# --- semente ---
# zera os eventos usados nos testes: a idempotencia e persistente por evento
D1 "DELETE FROM webhook_events WHERE id IN ('evt_teste_043','evt_teste_044','evt_teste_045');"
foreach ($id in @('042', '043', '044', '045')) {
  D1 "INSERT OR REPLACE INTO pieces (id,type,type_label,status,price_brl,title_pt,title_en,desc_pt,desc_en,length,tuning,created_at,updated_at) VALUES ('$id','naf','NAF Style','available',218500,'Peca $id','Piece $id','Desc.','Desc.','57 cm','A=432Hz',$agora,$agora);"
}
D1 "INSERT OR REPLACE INTO orders (id,piece_id,currency,amount,gateway,status,expires_at,created_at) VALUES ('ASHAR-043-TESTE','043','usd',40000,'stripe','pending',$fim,$agora);"
D1 "UPDATE pieces SET status='reserved', reserved_until=$fim, order_id='ASHAR-043-TESTE' WHERE id='043';"
D1 "INSERT OR REPLACE INTO orders (id,piece_id,currency,amount,gateway,status,expires_at,created_at) VALUES ('ASHAR-044-TESTE','044','usd',40000,'stripe','pending',$fim,$agora);"
D1 "UPDATE pieces SET status='reserved', reserved_until=$fim, order_id='ASHAR-044-TESTE' WHERE id='044';"
D1 "INSERT OR REPLACE INTO orders (id,piece_id,currency,amount,gateway,status,expires_at,created_at) VALUES ('ASHAR-045-OUTRO','045','usd',40000,'stripe','pending',$fim,$agora);"
D1 "UPDATE pieces SET status='reserved', reserved_until=$fim, order_id='ASHAR-045-OUTRO' WHERE id='045';"
# pedido de um terceiro comprador: o pagamento chega, mas a peca nao e dele
D1 "INSERT OR REPLACE INTO orders (id,piece_id,currency,amount,gateway,status,expires_at,created_at) VALUES ('ASHAR-045-ERRADO','045','usd',40000,'stripe','pending',$fim,$agora);"

Write-Host '1) checkout com chave Stripe invalida'
$r = Post '/api/checkout' @{ piece_id = '042'; currency = 'usd' } $cookie
Write-Host "   status=$($r.status) body=$($r.body)"
Write-Host "   peca 042: $((Consulta "SELECT status FROM pieces WHERE id='042'") -replace '\s+', ' ')"
Write-Host "   pedidos 042: $((Consulta "SELECT COUNT(*) AS c FROM orders WHERE piece_id='042'") -replace '\s+', ' ')"

Write-Host '2) webhook completed (assinatura valida)'
$payload = @{ id = 'evt_teste_043'; type = 'checkout.session.completed'; data = @{ object = @{ id = 'cs_teste_043'; payment_status = 'paid'; payment_intent = 'pi_teste_043'; client_reference_id = 'ASHAR-043-TESTE'; metadata = @{ piece_id = '043'; order_id = 'ASHAR-043-TESTE' } } } } | ConvertTo-Json -Depth 8 -Compress
$w = Invoke-WebRequest -Uri "$base/api/webhook/stripe" -Method POST -Body $payload -UseBasicParsing -TimeoutSec 30 -Headers @{ 'stripe-signature' = (Assina $payload) } -SkipHttpErrorCheck
Write-Host "   status=$([int]$w.StatusCode) body=$($w.Content)"
Write-Host "   peca 043: $((Consulta "SELECT status FROM pieces WHERE id='043'") -replace '\s+', ' ')"
Write-Host "   pedido 043: $((Consulta "SELECT status, payment_intent FROM orders WHERE id='ASHAR-043-TESTE'") -replace '\s+', ' ')"

Write-Host '3) reenvio do mesmo evento (idempotencia)'
$w = Invoke-WebRequest -Uri "$base/api/webhook/stripe" -Method POST -Body $payload -UseBasicParsing -TimeoutSec 30 -Headers @{ 'stripe-signature' = (Assina $payload) } -SkipHttpErrorCheck
Write-Host "   status=$([int]$w.StatusCode) body=$($w.Content)"

Write-Host '4) assinatura invalida'
$w = Invoke-WebRequest -Uri "$base/api/webhook/stripe" -Method POST -Body $payload -UseBasicParsing -TimeoutSec 30 -Headers @{ 'stripe-signature' = 't=1,v1=deadbeef' } -SkipHttpErrorCheck
Write-Host "   status=$([int]$w.StatusCode) body=$($w.Content)"

Write-Host '5) webhook expired (devolve a peca)'
$payloadExp = @{ id = 'evt_teste_044'; type = 'checkout.session.expired'; data = @{ object = @{ id = 'cs_teste_044'; client_reference_id = 'ASHAR-044-TESTE'; metadata = @{ piece_id = '044'; order_id = 'ASHAR-044-TESTE' } } } } | ConvertTo-Json -Depth 8 -Compress
$w = Invoke-WebRequest -Uri "$base/api/webhook/stripe" -Method POST -Body $payloadExp -UseBasicParsing -TimeoutSec 30 -Headers @{ 'stripe-signature' = (Assina $payloadExp) } -SkipHttpErrorCheck
Write-Host "   status=$([int]$w.StatusCode) body=$($w.Content)"
Write-Host "   peca 044: $((Consulta "SELECT status FROM pieces WHERE id='044'") -replace '\s+', ' ')"
Write-Host "   pedido 044: $((Consulta "SELECT status FROM orders WHERE id='ASHAR-044-TESTE'") -replace '\s+', ' ')"

Write-Host '6) pagamento de pedido que nao detem a reserva (caminho do estorno)'
$payloadErr = @{ id = 'evt_teste_045'; type = 'checkout.session.completed'; data = @{ object = @{ id = 'cs_teste_045'; payment_status = 'paid'; payment_intent = 'pi_teste_045'; client_reference_id = 'ASHAR-045-ERRADO'; metadata = @{ piece_id = '045'; order_id = 'ASHAR-045-ERRADO' } } } } | ConvertTo-Json -Depth 8 -Compress
$w = Invoke-WebRequest -Uri "$base/api/webhook/stripe" -Method POST -Body $payloadErr -UseBasicParsing -TimeoutSec 30 -Headers @{ 'stripe-signature' = (Assina $payloadErr) } -SkipHttpErrorCheck
Write-Host "   status=$([int]$w.StatusCode) body=$($w.Content)"
Write-Host "   peca 045: $((Consulta "SELECT status, order_id FROM pieces WHERE id='045'") -replace '\s+', ' ')"
Write-Host "   pedido 045 (errado): $((Consulta "SELECT status FROM orders WHERE id='ASHAR-045-ERRADO'") -replace '\s+', ' ')"
Write-Host "   pedido 045 (real): $((Consulta "SELECT status FROM orders WHERE id='ASHAR-045-OUTRO'") -replace '\s+', ' ')"

Write-Host '7) moeda invalida e BRL ainda nao implementado'
$r = Post '/api/checkout' @{ piece_id = '042'; currency = 'brl' } $cookie
Write-Host "   brl: status=$($r.status) body=$($r.body)"
$r = Post '/api/checkout' @{ piece_id = '042'; currency = 'xxx' } $cookie
Write-Host "   xxx: status=$($r.status) body=$($r.body)"
