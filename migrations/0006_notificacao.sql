-- Onda 2.7 (2026-12-09): registro do aviso de venda por e-mail.
--
-- `notified_at` e o instante do ultimo aviso enviado com sucesso;
-- `notified_error` guarda o ultimo erro, quando o envio falhou.
--
-- O aviso nunca derruba o webhook: se o envio falhar, o pedido continua
-- registrado e o painel mostra o erro — e o atelie pode reenviar a mao.
--
-- Como aplicar:
--   local:  wrangler d1 migrations apply DB --local
--   remoto: wrangler d1 migrations apply DB --remote   (com backup antes)
--
-- Como desfazer: as duas colunas podem ser removidas com
--   ALTER TABLE orders DROP COLUMN notified_at;
--   ALTER TABLE orders DROP COLUMN notified_error;
-- (SQLite moderno suporta DROP COLUMN; o dado e informativo, nao critico).

ALTER TABLE orders ADD COLUMN notified_at INTEGER;
ALTER TABLE orders ADD COLUMN notified_error TEXT;
