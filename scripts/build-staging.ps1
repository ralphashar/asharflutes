#
# Constrói o diretório de publicação do site (C:\ASHAR INFRA\sites\asharflutes\.publish\staging).
#
# Por que existe: o `wrangler pages deploy` ignora `.wranglerignore` e o store de
# assets do Pages acumula o que foi enviado em deploys anteriores do MESMO ambiente.
# O site não deve carregar `package.json`, `wrangler.toml` nem `.dev.vars` para a
# internet. Este script monta uma copia limpa com o que o site realmente precisa:
#
#   index.html, as 3 imagens, _redirects, functions/ e arquivos de guarda nos caminhos antigos.
#
# Uso:  pwsh -File scripts\build-staging.ps1
# Depois: wrangler pages deploy .publish/staging --cwd <raiz do repo> --project-name asharflutes --branch <branch>
#
$ErrorActionPreference = 'Stop'

$raiz = Split-Path -Parent $PSScriptRoot
$destino = Join-Path $raiz '.publish\staging'

if (-not (Test-Path $destino)) {
  New-Item -ItemType Directory -Force -Path $destino | Out-Null
}

# 1. assets do site
foreach ($arquivo in @('index.html', 'hero-bg.jpg', 'bamboo-forest.jpg', 'colibri-gold.png', '_redirects')) {
  Copy-Item (Join-Path $raiz $arquivo) $destino -Force
}

# 2. functions (rotas da camada dinamica) — arquivo a arquivo, sem recursao de copia em bloco
Get-ChildItem -Path (Join-Path $raiz 'functions') -Recurse -File | ForEach-Object {
  $relativo = $_.FullName.Substring((Join-Path $raiz 'functions').Length + 1)
  $alvo = Join-Path (Join-Path $destino 'functions') $relativo
  New-Item -ItemType Directory -Force -Path (Split-Path $alvo) | Out-Null
  Copy-Item $_.FullName $alvo -Force
}

# 3. guardas: os caminhos que deploys antigos publicaram continuam no store de
#    assets do ambiente. Enviamos um substituto inerte em cada um deles, para que
#    nenhum arquivo de projeto (em especial `.dev.vars`) continue exposto.
$guardas = @{
  '.dev.vars'         = "# Arquivo desativado por seguranca em 2026-12-09.`n# O arquivo real vive fora do repositorio (C:\_ashar-segredos).`n"
  '.dev.vars.example' = "# Arquivo desativado por seguranca em 2026-12-09.`n"
  'package.json'      = "{`n  `"name`": `"asharflutes-site`",`n  `"private`": true`n}`n"
  'wrangler.toml'     = "# Arquivo de configuracao removido do site publico em 2026-12-09.`n# O real vive no repositorio: sites/asharflutes/wrangler.toml`n"
}
foreach ($nome in $guardas.Keys) {
  [System.IO.File]::WriteAllText(
    (Join-Path $destino $nome),
    $guardas[$nome],
    [System.Text.UTF8Encoding]::new($false)
  )
}

Write-Output "staging pronto em $destino"
Get-ChildItem -Path $destino -Recurse -File | ForEach-Object { $_.FullName.Substring($destino.Length + 1) }
