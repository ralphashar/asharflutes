/**
 * POST /api/admin/reconcile — Onda 2' (2026-12-09).
 *
 * Rede de seguranca para o caso "a pessoa pagou, mas a venda nao fechou":
 * o webhook pode se perder, chegar em formato inesperado ou ser rejeitado.
 * Aqui o painel manda o id do pedido, a Function consulta a sessao **na
 * Stripe** (fonte da verdade do pagamento) e aplica o desfecho:
 *
 *   pagamento `paid` e reserva ainda valida -> a peca vira `sold`;
 *   pagamento `paid` e reserva nao e mais desta ordem -> o pagamento e estornado;
 *   pagamento nao confirmado -> nada e feito, e a peca continua reservada.
 *
 * Nao confia em valor nenhum vindo do navegador: o valor lido e o da Stripe.
 */

import type { Env } from '../../_lib/env';
import { json, readJson } from '../../_lib/env';
import { requireAdmin } from '../../_lib/admin-auth';
import { confirmSale, getOrder, markOrder, saveOrderCustomer } from '../../_lib/db';
import { extractCollectedData, retrieveCheckoutSession } from '../../_lib/stripe';
import { avisarVenda } from '../../_lib/email';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const origem = new URL(request.url).origin;
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const body = await readJson<{ order_id?: unknown }>(request);
  const orderId = typeof body?.order_id === 'string' ? body.order_id.trim() : '';
  if (!orderId) return json({ error: 'order_id obrigatorio' }, 400);

  if (!env.STRIPE_SECRET_KEY) return json({ error: 'Stripe nao configurado' }, 503);

  const order = await getOrder(env.DB, orderId);
  if (!order) return json({ error: 'pedido nao encontrado' }, 404);
  if (!order.gateway_ref) return json({ error: 'pedido sem sessao de pagamento' }, 409);

  const session = await retrieveCheckoutSession(env.STRIPE_SECRET_KEY, order.gateway_ref);
  if (!session) return json({ error: 'sessao nao encontrada na Stripe' }, 404);

  if (session.payment_status !== 'paid') {
    return json(
      {
        error: 'pagamento nao confirmado',
        payment_status: session.payment_status ?? null,
        order_status: order.status,
        coletas: {
          endereco_entrega: session.shipping_address_collection ?? null,
          endereco_cobranca: session.billing_address_collection ?? null,
        },
      },
      409,
    );
  }

  const now = Date.now();
  const sold = await confirmSale(env.DB, order.piece_id, order.id, now);

  // Nome, e-mail e enderecos coletados pelo gateway, mesmo quando a peca nao
  // pode ser vendida para quem pagou.
  await saveOrderCustomer(env.DB, order.id, extractCollectedData(session));

  if (!sold) {
    // A reserva nao e mais deste pedido. O pagamento esta confirmado, mas a
    // peca nao e mais de quem pagou: **nao ha estorno automatico**. O pedido
    // fica em conferencia para o atelie decidir (vender ou estornar a mao).
    await markOrder(env.DB, order.id, 'paid_pending_review', session.payment_intent ?? null);
    await avisarVenda(env, { orderId: order.id, status: 'paid_pending_review', origem });
    return json({
      ok: true,
      sold: false,
      order_status: 'paid_pending_review',
      aviso: 'pagamento confirmado, mas a peça não está mais reservada por este pedido: decida no painel',
    });
  }

  await markOrder(env.DB, order.id, 'paid', session.payment_intent ?? null);
  await avisarVenda(env, { orderId: order.id, status: 'paid', origem });
  return json({
    ok: true,
    sold: true,
    piece_id: order.piece_id,
    amount: order.amount,
    currency: order.currency,
    order_status: 'paid',
  });
};
