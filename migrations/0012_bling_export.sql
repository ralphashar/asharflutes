-- Onda 4.2 (2026-12-11): dados que a exportacao para o Bling precisa.
--
-- `amount_base_brl` e' o valor em **BRL sem o spread** (o preco da peca no dia
-- da venda). Ele e' gravado no momento do checkout, nao recalculado depois: a
-- taxa de cambio e o spread mudam, e o pedido no Bling precisa do valor daquele
-- dia. Para venda em BRL, e' o proprio `amount`.
--
-- `buyer_document` e' o CPF/CNPJ da venda nacional. Hoje ele so vai para o
-- Asaas na criacao do cliente; sem gravar aqui, o contato do Bling fica sem
-- documento. Na venda internacional fica NULL de proposito (o Bling aceita
-- contato estrangeiro sem documento).
--
-- As colunas `bling_*` guardam o resultado da exportacao: ids do contato e do
-- pedido no Bling (idempotencia), quando foi exportado e o ultimo erro. Elas
-- sao a memoria do que ja saiu daqui — sem elas, um clique duplo criaria dois
-- pedidos no ERP.
--
-- Como aplicar:
--   local:  wrangler d1 migrations apply DB --local
--   remoto: wrangler d1 migrations apply DB --remote   (com backup antes)
--
-- Como desfazer:
--   ALTER TABLE orders DROP COLUMN amount_base_brl;
--   ALTER TABLE orders DROP COLUMN buyer_document;
--   ALTER TABLE orders DROP COLUMN payment_method;
--   ALTER TABLE orders DROP COLUMN bling_contact_id;
--   ALTER TABLE orders DROP COLUMN bling_order_id;
--   ALTER TABLE orders DROP COLUMN bling_exported_at;
--   ALTER TABLE orders DROP COLUMN bling_export_error;

ALTER TABLE orders ADD COLUMN amount_base_brl INTEGER;
ALTER TABLE orders ADD COLUMN buyer_document TEXT;
-- Metodo real do pagamento ('pix' | 'cartao'), gravado no webhook. O Stripe e' sempre
-- cartao; no Asaas o comprador escolhe no Checkout e so o webhook sabe qual foi.
ALTER TABLE orders ADD COLUMN payment_method TEXT;
ALTER TABLE orders ADD COLUMN bling_contact_id INTEGER;
ALTER TABLE orders ADD COLUMN bling_order_id INTEGER;
ALTER TABLE orders ADD COLUMN bling_exported_at INTEGER;
ALTER TABLE orders ADD COLUMN bling_export_error TEXT;

-- Pedidos anteriores a esta migracao nao tem o valor base. Para os que estao em
-- BRL, o proprio `amount` ja e' o base (nao ha spread na compra nacional).
UPDATE orders SET amount_base_brl = amount WHERE currency = 'brl' AND amount_base_brl IS NULL;
