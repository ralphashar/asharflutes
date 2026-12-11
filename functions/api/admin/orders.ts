/**
 * GET /api/admin/orders — Onda 2.6 (2026-12-09).
 *
 * Lista de pedidos do painel.
 *
 * Por que existe: a coluna "Pedido" da lista de pecas so aparece enquanto a
 * peca esta **reservada**. Quando a venda fecha, `confirmSale` limpa o
 * `order_id` da peca — e o pedido (com nome, e-mail e endereco do comprador)
 * saiava da tela. O atelie perdia justamente o que precisa para enviar a
 * peca. Aqui os pedidos ficam sempre visiveis.
 *
 * Somente leitura: estornar continua sendo uma acao explicita do atelie
 * (`POST /api/admin/refund`).
 */

import type { Env } from '../../_lib/env';
import { json } from '../../_lib/env';
import { requireAdmin } from '../../_lib/admin-auth';
import { listOrders, type OrderListRow } from '../../_lib/db';
import { addressLines } from '../../_lib/address';

function view(row: OrderListRow) {
  return {
    id: row.id,
    piece_id: row.piece_id,
    piece_title: row.piece_title,
    piece_type_label: row.piece_type_label,
    piece_status: row.piece_status,
    currency: row.currency,
    amount: row.amount,
    gateway: row.gateway,
    gateway_ref: row.gateway_ref,
    status: row.status,
    created_at: row.created_at,
    expires_at: row.expires_at,
    customer_name: row.customer_name,
    customer_email: row.customer_email,
    customer_phone: row.customer_phone,
    shipping_address: addressLines(row.shipping_address),
    billing_address: addressLines(row.billing_address),
    checkout_link: row.checkout_link,
    retorno: row.retorno,
    notified_at: row.notified_at ?? null,
    notified_error: row.notified_error ?? null,
    lang: row.lang ?? null,
    buyer_notified_at: row.buyer_notified_at ?? null,
    buyer_notified_error: row.buyer_notified_error ?? null,
    // Exportacao ao Bling (Onda 4.2): o painel mostra o estado e o botao.
    amount_base_brl: row.amount_base_brl ?? null,
    buyer_document: row.buyer_document ?? null,
    payment_method: row.payment_method ?? null,
    bling_contact_id: row.bling_contact_id ?? null,
    bling_order_id: row.bling_order_id ?? null,
    bling_exported_at: row.bling_exported_at ?? null,
    bling_export_error: row.bling_export_error ?? null,
    // Rastreio (Onda 4.3).
    tracking_url: row.tracking_url ?? null,
    shipped_at: row.shipped_at ?? null,
    shipped_notified_at: row.shipped_notified_at ?? null,
    shipped_notified_error: row.shipped_notified_error ?? null,
  };
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const rows = await listOrders(env.DB, 100);
  return json({ orders: rows.map(view) });
};
