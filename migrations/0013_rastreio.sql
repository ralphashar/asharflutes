-- Onda 4.3 (2026-12-11): rastreio e aviso de envio.
--
-- O atelie cola o link de rastreio no pedido e dispara o e-mail que a
-- confirmacao de compra ja promete ao comprador ("voce recebe o codigo de
-- rastreio quando a encomenda for despachada").
--
-- `tracking_url` guarda o link **completo** (FedEx, DHL, EMS, Sedex). Se o
-- atelie colar so o codigo, o painel monta o link dos Correios antes de salvar —
-- assim o e-mail nunca sai com um codigo solto que o comprador nao consegue usar.
--
-- `shipped_at` e' quando o envio foi marcado; `shipped_notified_*` registram o
-- e-mail (mesmo padrao de `buyer_notified_at`/`buyer_notified_error`, para o
-- painel poder reenviar sem duplicar).
--
-- Como aplicar:
--   local:  wrangler d1 migrations apply DB --local
--   remoto: wrangler d1 migrations apply DB --remote   (com backup antes)
--
-- Como desfazer:
--   ALTER TABLE orders DROP COLUMN tracking_url;
--   ALTER TABLE orders DROP COLUMN shipped_at;
--   ALTER TABLE orders DROP COLUMN shipped_notified_at;
--   ALTER TABLE orders DROP COLUMN shipped_notified_error;

ALTER TABLE orders ADD COLUMN tracking_url TEXT;
ALTER TABLE orders ADD COLUMN shipped_at INTEGER;
ALTER TABLE orders ADD COLUMN shipped_notified_at INTEGER;
ALTER TABLE orders ADD COLUMN shipped_notified_error TEXT;
