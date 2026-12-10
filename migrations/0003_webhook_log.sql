-- Onda 2' (2026-12-09): observabilidade do webhook e reconciliacao manual.
--
-- `webhook_events.type` e `webhook_events.payload` guardam o que a Stripe
-- entregou. Sem isso, um evento aceito mas sem efeito (formato inesperado) era
-- impossivel de diagnosticar depois.

ALTER TABLE webhook_events ADD COLUMN type TEXT;
ALTER TABLE webhook_events ADD COLUMN payload TEXT;
