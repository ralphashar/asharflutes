-- Onda 5.2 (2026-12-11): estado de processamento do webhook.
--
-- Por que existe: o handler gravava o evento em `webhook_events` **antes** de
-- processar. Se o processamento falhasse (resolucao da sessao na Stripe, rede),
-- a resposta continuava 200 e a Stripe considerava o evento entregue; um reenvio
-- caia como "duplicado" e tambem nao processava. Numa venda paga isso significa
-- dinheiro recebido e venda nao fechada — sem aviso, sem Bling.
--
-- Regra nova:
--   * `processed_at` NULL  -> tentativa em andamento ou que falhou (pode reprocessar);
--   * `processed_at` cheio -> concluido com sucesso (reenvio e' duplicado);
--   * `attempts`           -> quantas vezes o evento foi processado (diagnostico);
--   * `last_error`         -> ultimo erro visto, para o painel e para o suporte.
--
-- Como aplicar:
--   remoto: wrangler d1 migrations apply DB --remote   (com backup antes)
--
-- Como desfazer:
--   ALTER TABLE webhook_events DROP COLUMN processed_at;
--   ALTER TABLE webhook_events DROP COLUMN attempts;
--   ALTER TABLE webhook_events DROP COLUMN last_error;

ALTER TABLE webhook_events ADD COLUMN processed_at INTEGER;
ALTER TABLE webhook_events ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE webhook_events ADD COLUMN last_error TEXT;

-- Os eventos que ja estavam gravados foram processados com sucesso: sem isso
-- um reenvio antigo da Stripe seria reprocessado e poderia reabrir uma venda
-- ja fechada.
UPDATE webhook_events SET processed_at = received_at, attempts = 1 WHERE processed_at IS NULL;
