-- Onda 2.8 (2026-12-10): idioma do comprador e registro do e-mail de
-- confirmacao enviado a ele.
--
-- `lang` e o idioma escolhido pelo comprador no site (pt, en, fr, es, it).
-- E o que define o idioma do e-mail de confirmacao e da tela de pagamento da
-- Stripe. Ingressos antes desta migracao ficam sem idioma: o e-mail vai em
-- ingles (padrao).
--
-- `buyer_notified_at` / `buyer_notified_error` registram o envio da
-- confirmacao ao comprador — o atelie precisa saber se o comprador recebeu.
--
-- Como aplicar:
--   local:  wrangler d1 migrations apply DB --local
--   remoto: wrangler d1 migrations apply DB --remote   (com backup antes)
--
-- Como desfazer:
--   ALTER TABLE orders DROP COLUMN lang;
--   ALTER TABLE orders DROP COLUMN buyer_notified_at;
--   ALTER TABLE orders DROP COLUMN buyer_notified_error;

ALTER TABLE orders ADD COLUMN lang TEXT;
ALTER TABLE orders ADD COLUMN buyer_notified_at INTEGER;
ALTER TABLE orders ADD COLUMN buyer_notified_error TEXT;
