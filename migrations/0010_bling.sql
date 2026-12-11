-- Onda 4.1 (2026-12-11): credenciais OAuth do Bling.
--
-- O aplicativo privado do Bling troca o `authorization_code` por um
-- `access_token` (6 h) e um `refresh_token` (30 dias). E' esse par que permite
-- criar contato e pedido de venda na conta do atelie.
--
-- Por que no D1 e nao no secret do Pages: o token muda a cada renovacao (a cada
-- 6 h), e secret nao pode ser escrito pela propria Function. O D1 ja guarda os
-- outros estados privados do site (pedidos, codigos de login do painel).
--
-- `bling_auth` tem **uma linha** (`id = 1`): a conta e' uma so. O `CHECK` do id
-- evita que uma segunda autorizacao crie uma linha paralela e deixe a antiga
-- valendo sem ninguem saber.
--
-- Os tokens nunca saem para o navegador: as rotas do painel devolvem apenas
-- `conectado`, datas e escopos.
--
-- Como aplicar:
--   local:  wrangler d1 migrations apply DB --local
--   remoto: wrangler d1 migrations apply DB --remote   (com backup antes)
--
-- Como desfazer:
--   DROP TABLE bling_auth;

CREATE TABLE IF NOT EXISTS bling_auth (
  id            INTEGER PRIMARY KEY CHECK (id = 1),
  access_token  TEXT NOT NULL,
  refresh_token TEXT,
  -- Epoch ms em que o access_token deixa de valer.
  expires_at    INTEGER NOT NULL,
  -- Escopos concedidos, como o Bling devolveu (diagnostico).
  scope         TEXT,
  -- Epoch ms da autorizacao/renovacao.
  updated_at    INTEGER NOT NULL
);
