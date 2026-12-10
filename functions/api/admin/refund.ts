/**
 * POST /api/admin/refund — Onda 2.5 (2026-12-09).
 *
 * Estorno **manual**. O estorno automatico foi removido de proposito: quando o
 * pagamento chega depois da reserva expirar, a peca pode ja ter sido reservada
 * por outra pessoa, e a decisao de vender ou devolver o dinheiro e do atelie.
 *
 * Este endpoint e a acao explicita para isso: o atelie clica "Estornar" no
 * painel, a Function chama `POST /v1/refunds` na Stripe e marca o pedido.
 */

import type { Env } from '../../_lib/env';
import { json, readJson } from '../../_lib/env';
import { requireAdmin } from '../../_lib/admin-auth';
import { getOrder, markOrder, releaseSoldPiece } from '../../_lib/db';
import { retrieveCheckoutSession } from '../../_lib/stripe';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const body = await readJson<{ order_id?: unknown }>(request);
  const orderId = typeof body?.order_id === 'string' ? body.order_id.trim() : '';
  if (!orderId) return json({ error: 'order_id obrigatorio' }, 400);

  if (!env.STRIPE_SECRET_KEY) return json({ error: 'Stripe nao configurado' }, 503);

  const order = await getOrder(env.DB, orderId);
  if (!order) return json({ error: 'pedido nao encontrado' }, 404);
  if (order.status === 'refunded') return json({ error: 'pedido ja estornado' }, 409);
  if (!order.gateway_ref) return json({ error: 'pedido sem sessao de pagamento' }, 409);

  const session = await retrieveCheckoutSession(env.STRIPE_SECRET_KEY, order.gateway_ref);
  const paymentIntent = session?.payment_intent ?? null;
  if (!paymentIntent) {
    return json({ error: 'a sessao nao tem pagamento para estornar' }, 409);
  }

  const body2 = new URLSearchParams();
  body2.set('payment_intent', paymentIntent);
  body2.set('reason', 'requested_by_customer');
  body2.set('metadata[order_id]', orderId);

  const res = await fetch('https://api.stripe.com/v1/refunds', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
      'content-type': 'application/x-www-form-urlencoded',
      'idempotency-key': `refund-${orderId}`,
    },
    body: body2.toString(),
  });

  if (!res.ok) {
    return json({ error: 'a Stripe recusou o estorno' }, 502);
  }

  await markOrder(env.DB, orderId, 'refunded', paymentIntent);

  // Pedido `paid` significa que a venda foi fechada por ESTE pedido: a peca
  // saiu do acervo e o dinheiro voltou, entao ela volta para a vitrine.
  // Em `paid_pending_review` a peca e de outra pessoa e nao e tocada.
  let pecaLiberada = false;
  if (order.status === 'paid') {
    pecaLiberada = await releaseSoldPiece(env.DB, order.piece_id, Date.now());
  }

  return json({
    ok: true,
    order_status: 'refunded',
    piece_id: order.piece_id,
    piece_released: pecaLiberada,
  });
};
