-- Onda 1' (2026-12-09): catalogo e precos server-side com painel admin.
--
-- Fonte unica de verdade: D1. A planilha Google, o modelo CSV e o
-- `catalog/prices.json` saem do desenho. O preco em BRL e o unico valor
-- cadastrado; USD e EUR sao calculados no servidor (cambio do dia + spread).
--
-- Como aplicar:
--   local:  wrangler d1 migrations apply DB --local
--   remoto: wrangler d1 migrations apply DB --remote   (somente com autorizacao)
--
-- Como desfazer: DROP TABLE pieces, orders, settings, fx_rates. Nao ha dados
-- de producao nesta onda, portanto o rollback e a simples remocao do schema.

CREATE TABLE IF NOT EXISTS pieces (
  id             TEXT PRIMARY KEY,              -- '042' (3 digitos)
  type           TEXT NOT NULL,                 -- naf | bansuri | shakuhachi | transverse | ...
  type_label     TEXT NOT NULL,                 -- rotulo exibido no card
  status         TEXT NOT NULL DEFAULT 'available', -- available | reserved | sold | hidden
  price_brl      INTEGER NOT NULL,              -- centavos de BRL
  title_pt       TEXT NOT NULL,
  title_en       TEXT,
  title_fr       TEXT,
  title_es       TEXT,
  title_it       TEXT,
  desc_pt        TEXT NOT NULL,
  desc_en        TEXT,
  desc_fr        TEXT,
  desc_es        TEXT,
  desc_it        TEXT,
  length         TEXT,
  tuning         TEXT,
  video_key      TEXT,                          -- chave do objeto no R2 (sem prefixo)
  reserved_until INTEGER,                       -- epoch ms; NULL fora de reserva
  order_id       TEXT,                          -- pedido que detem a reserva
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pieces_status ON pieces (status);

CREATE TABLE IF NOT EXISTS orders (
  id          TEXT PRIMARY KEY,
  piece_id    TEXT NOT NULL REFERENCES pieces (id),
  currency    TEXT NOT NULL,                    -- usd | eur | brl
  amount      INTEGER NOT NULL,                 -- centavos na moeda do pedido
  gateway     TEXT NOT NULL,                    -- stripe | asaas
  gateway_ref TEXT,                             -- id da sessao/pagamento no gateway
  status      TEXT NOT NULL,                    -- pending | paid | expired | refunded
  expires_at  INTEGER NOT NULL,                 -- fim da reserva, epoch ms
  created_at  INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_piece ON orders (piece_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders (status, expires_at);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Uma linha por dia (UTC): o cambio e fixado no primeiro acesso do dia.
CREATE TABLE IF NOT EXISTS fx_rates (
  day         TEXT PRIMARY KEY,                 -- 'YYYY-MM-DD'
  brl_per_usd REAL NOT NULL,
  brl_per_eur REAL NOT NULL,
  source      TEXT NOT NULL,
  fetched_at  INTEGER NOT NULL
);

INSERT OR IGNORE INTO settings (key, value) VALUES ('fx_spread', '0.05');
