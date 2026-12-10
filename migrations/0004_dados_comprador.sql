-- Onda 2.5 (2026-12-09): dados do comprador e do endereco no pedido.
--
-- A Stripe coleta endereco de entrega e de faturamento na pagina hospedada
-- (shipping_address_collection / billing_address_collection). Esses dados
-- chegam pelo webhook, dentro do objeto da sessao — e sao gravados aqui para
-- o atelie ter nome, e-mail, telefone e endereco do comprador.

ALTER TABLE orders ADD COLUMN customer_email TEXT;
ALTER TABLE orders ADD COLUMN customer_name TEXT;
ALTER TABLE orders ADD COLUMN customer_phone TEXT;
ALTER TABLE orders ADD COLUMN shipping_address TEXT;  -- JSON
ALTER TABLE orders ADD COLUMN billing_address TEXT;   -- JSON
