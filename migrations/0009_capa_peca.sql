-- Onda 2.9 (2026-12-10): capa e foto da peca.
--
-- `poster_key` e a **imagem de capa** — um frame do proprio video (o painel
-- extrai o primeiro quadro com o canvas do navegador e envia para o R2). E o que
-- aparece como `og:image` (a miniatura no WhatsApp, na busca e no Google
-- Merchant) e como imagem de espera do video na pagina.
--
-- `photo_key` e a **foto** que o atelie envia para o feed do Google Merchant.
-- Ela NAO aparece na pagina: a vitrine mostra so o video.
--
-- Como aplicar:
--   local:  wrangler d1 migrations apply DB --local
--   remoto: wrangler d1 migrations apply DB --remote   (com backup antes)
--
-- Como desfazer:
--   ALTER TABLE pieces DROP COLUMN poster_key;
--   ALTER TABLE pieces DROP COLUMN photo_key;

ALTER TABLE pieces ADD COLUMN poster_key TEXT;
ALTER TABLE pieces ADD COLUMN photo_key TEXT;
