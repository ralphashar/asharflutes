-- Onda 2' (2026-12-09): reserva de peca, checkout Stripe e webhook.
--
-- O que muda em relacao a 0001:
--   - `webhook_events` guarda os ids de evento ja processados (idempotencia);
--   - `orders.payment_intent` guarda o pagamento da Stripe, necessario para
--     estornar quando o pagamento chega depois da reserva ter expirado.

ALTER TABLE orders ADD COLUMN payment_intent TEXT;

CREATE TABLE IF NOT EXISTS webhook_events (
  id          TEXT PRIMARY KEY,     -- id do evento no gateway
  provider    TEXT NOT NULL,        -- stripe | asaas
  received_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_provider ON webhook_events (provider, received_at);
