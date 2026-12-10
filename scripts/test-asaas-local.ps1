<#
  Teste local do checkout BRL (Asaas) — Onda 3' (2026-12-09).

  Exercita, contra o `wrangler pages dev` com D1 local:
    1. formulario /checkout/brl mostra a peca e o valor em BRL;
    2. CPF invalido e barrado antes de falar com o Asaas;
    3. falha do Asaas (chave de teste) devolve a reserva e a peca volta ao acervo;
    4. webhook sem token / com token errado -> 403;
    5. webhook PAYMENT_CONFIRMED -> peca `sold`, pedido `paid`;
    6. reenvio do mesmo evento -> idempotente;
    7. webhook PAYMENT_DELETED -> peca volta ao acervo, pedido `expired`.

  Pre-requisito: o dev rodando com
    -b ASAAS_ACCESS_TOKEN=fake
    -b ASAAS_WEBHOOK_TOKEN=whsec_teste_local_asaas

  Uso: pwsh -File scripts\test-asaas-local.ps1
#>
$ErrorActionPreference = 'Stop'

$raiz = 'C:\ASHAR INFRA\sites\asharflutes'
$wrangler = "$raiz\node_modules\.bin\wrangler.cmd"
$base = 'http://127.0.0.1:8788'
$webhookToken = 'whsec_teste_local_asaas'
$adminKey = (Get-Content 'C:\_ashar-segredos\asharflutes-admin.txt' -Raw).Trim()

function D1([string]$sql) {
  & $wrangler d1 execute DB --local --command $sql --cwd $raiz 2>&1 | Out-Null
}

function Consulta([string]$sql) {
  $out = & $wrangler d1 execute DB --local --command $sql --cwd $raiz 2>&1 | Out-String
  if ($out -match '\[\s*\{\s*"results"\s*:\s*\[\s*\{([^}]*)\}') { return $Matches[1] -replace '\s+', ' ' }
  return ($out -replace '\s+', ' ')
}

# CPF valido de teste (111.444.777-35) e um invalido
#atencao: no segundo digito verificador os pesos sao 11..2 (no primeiro, 10..2)
$cpfOk = '11144477735'
$cpfRuim = '11144477738'

function PostForm([string]$path, [hashtable]$campos, [string]$cookie) {
  $r = Invoke-WebRequest -Uri "$base$path" -Method POST -Body $campos -UseBasicParsing -TimeoutSec 30 -SkipHttpErrorCheck -Headers @{ Cookie = $cookie }
  return [pscustomobject]@{ status = [int]$r.StatusCode; body = [string]$r.Content; headers = $r.Headers }
}

# sessao do admin
$login = Invoke-WebRequest -Uri "$base/admin/login" -Method POST -Body @{ key = $adminKey } -UseBasicParsing -TimeoutSec 20 -MaximumRedirection 0 -SkipHttpErrorCheck -ErrorAction SilentlyContinue
$adminCookie = (($login.Headers['Set-Cookie'] -join ' ') -split ';')[0]
if (-not $adminCookie) { throw 'login do admin falhou' }

# semente
$agora = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$fim = $agora + (3 * 24 * 60 * 60 * 1000)
D1 "DELETE FROM webhook_events WHERE id LIKE 'pay_teste%';"
foreach ($id in @('042', '043')) {
  D1 "INSERT OR REPLACE INTO pieces (id,type,type_label,status,price_brl,title_pt,title_en,desc_pt,desc_en,length,tuning,created_at,updated_at) VALUES ('$id','naf','NAF Style','available',218500,'Peca $id','Piece $id','Desc.','Desc.','57 cm','A=432Hz',$agora,$agora);"
}
D1 "INSERT OR REPLACE INTO orders (id,piece_id,currency,amount,gateway,gateway_ref,status,expires_at,created_at) VALUES ('ASHAR-043-TESTE','043','brl',218500,'asaas','pay_teste_043','pending',$fim,$agora);"
D1 "UPDATE pieces SET status='reserved', reserved_until=$fim, order_id='ASHAR-043-TESTE' WHERE id='043';"

Write-Host '1) formulario de BRL'
$form = Invoke-WebRequest -Uri "$base/checkout/brl?peca=042" -UseBasicParsing -TimeoutSec 20 -SkipHttpErrorCheck
$csrf = ([regex]::Match([string]$form.Content, 'name="csrf" value="([^"]+)"')).Groups[1].Value
# o cookie precisa do nome: "ashar_csrf=<token>"
$cookieValue = (($form.Headers['Set-Cookie'] -join ' ') -split ';')[0].Split('=')[1]
$cookie = "ashar_csrf=$cookieValue"
Write-Host "   status=$([int]$form.StatusCode) tem-form=$(([string]$form.Content).Contains('cpf_cnpj')) csrf=$($csrf.Length) caracteres"

$base_ = @{
  piece_id = '042'; csrf = $csrf; name = 'Comprador de Teste'; email = 'teste@example.com'
  cpf_cnpj = $cpfOk; phone = '11999999999'; street = 'Rua de Teste'; number = '100'
  complement = ''; neighborhood = 'Centro'; postal_code = '01001000'; city = 'Sao Paulo'; state = 'SP'; country = 'BRA'
}

Write-Host '2) CPF invalido'
$ruim = $base_.Clone()
$ruim['cpf_cnpj'] = $cpfRuim
$r = PostForm '/checkout/brl' $ruim $cookie
Write-Host "   status=$($r.status) contem-erro=$(([string]$r.body).Contains('CPF ou CNPJ inválido'))"

Write-Host '3) falha do Asaas devolve a reserva'
$r = PostForm '/checkout/brl' $base_ $cookie
Write-Host "   status=$($r.status) (502 = o Asaas recusou a chave de teste)"
Write-Host "   peca 042: $(Consulta "SELECT status FROM pieces WHERE id='042'")"

Write-Host '4) webhook sem token e com token errado'
$payload = @{ event = 'PAYMENT_CONFIRMED'; payment = @{ id = 'pay_teste_043'; externalReference = 'ASHAR-043-TESTE'; status = 'CONFIRMED' } } | ConvertTo-Json -Depth 5 -Compress
$r = Invoke-WebRequest -Uri "$base/api/webhook/asaas" -Method POST -Body $payload -ContentType 'application/json' -UseBasicParsing -TimeoutSec 20 -SkipHttpErrorCheck
Write-Host "   sem token -> $([int]$r.StatusCode)"
$r = Invoke-WebRequest -Uri "$base/api/webhook/asaas" -Method POST -Body $payload -ContentType 'application/json' -Headers @{ 'asaas-access-token' = 'errado' } -UseBasicParsing -TimeoutSec 20 -SkipHttpErrorCheck
Write-Host "   token errado -> $([int]$r.StatusCode)"

Write-Host '5) webhook PAYMENT_CONFIRMED'
$r = Invoke-WebRequest -Uri "$base/api/webhook/asaas" -Method POST -Body $payload -ContentType 'application/json' -Headers @{ 'asaas-access-token' = $webhookToken } -UseBasicParsing -TimeoutSec 20 -SkipHttpErrorCheck
Write-Host "   status=$([int]$r.StatusCode) body=$($r.Content)"
Write-Host "   peca 043: $(Consulta "SELECT status FROM pieces WHERE id='043'")"
Write-Host "   pedido 043: $(Consulta "SELECT status FROM orders WHERE id='ASHAR-043-TESTE'")"

Write-Host '6) reenvio do mesmo evento'
$r = Invoke-WebRequest -Uri "$base/api/webhook/asaas" -Method POST -Body $payload -ContentType 'application/json' -Headers @{ 'asaas-access-token' = $webhookToken } -UseBasicParsing -TimeoutSec 20 -SkipHttpErrorCheck
Write-Host "   status=$([int]$r.StatusCode) body=$($r.Content)"

Write-Host '7) webhook PAYMENT_DELETED (devolve a peca)'
D1 "INSERT OR REPLACE INTO orders (id,piece_id,currency,amount,gateway,gateway_ref,status,expires_at,created_at) VALUES ('ASHAR-042-TESTE','042','brl',218500,'asaas','pay_teste_042','pending',$fim,$agora);"
D1 "UPDATE pieces SET status='reserved', reserved_until=$fim, order_id='ASHAR-042-TESTE' WHERE id='042';"
$payload2 = @{ event = 'PAYMENT_DELETED'; payment = @{ id = 'pay_teste_042'; externalReference = 'ASHAR-042-TESTE'; status = 'DELETED' } } | ConvertTo-Json -Depth 5 -Compress
$r = Invoke-WebRequest -Uri "$base/api/webhook/asaas" -Method POST -Body $payload2 -ContentType 'application/json' -Headers @{ 'asaas-access-token' = $webhookToken } -UseBasicParsing -TimeoutSec 20 -SkipHttpErrorCheck
Write-Host "   status=$([int]$r.StatusCode) body=$($r.Content)"
Write-Host "   peca 042: $(Consulta "SELECT status FROM pieces WHERE id='042'")"
Write-Host "   pedido 042: $(Consulta "SELECT status FROM orders WHERE id='ASHAR-042-TESTE'")"
