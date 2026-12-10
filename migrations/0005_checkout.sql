-- Onda 3'' (2026-12-09): Checkout hospedado do Asaas.
--
-- `checkout_link` e o link da tela de pagamento do Asaas (util para reenviar
-- ao comprador). `retorno` diz se o Checkout foi criado COM o callback de
-- volta para /pedido ('auto') ou sem ele ('sem') — o que acontece quando o
-- dominio da callback nao esta cadastrado na conta do Asaas.

ALTER TABLE orders ADD COLUMN checkout_link TEXT;
ALTER TABLE orders ADD COLUMN retorno TEXT;
