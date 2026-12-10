/**
 * POST /api/admin/asaas/confirm — Onda 3' (2026-12-09).
 *
 * Confirma o pagamento de uma cobranca **no sandbox do Asaas**. Existe porque
 * as cobrancas de sandbox nao compensam sozinhas: a documentacao do Asaas
 * exige a confirmacao manual do recebimento. O endpoint
 * `POST /v3/sandbox/payment/{id}/confirm` so existe no sandbox, e esta acao
 * fica bloqueada fora dele (`ASAAS_ENVIRONMENT`).
 *
 * Efeito pratico: no painel, um clique confirma o pagamento e o webhook
 * (`PAYMENT_RECEIVED`) faz o resto — a peca vira `sold` sozinha.
 */

import type { Env } from '../../../_lib/env';
import { json, readJson } from '../../../_lib/env';
import { requireAdmin } from '../../../_lib/admin-auth';
import { getOrder } from '../../../_lib/db';
import { confirmSandboxPayment } from '../../../_lib/asaas';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  if ((env.ASAAS_ENVIRONMENT ?? 'sandbox').toLowerCase() !== 'sandbox') {
    return json({ error: 'confirmacao de pagamento so existe no sandbox' }, 403);
  }

  const body = await readJson<{ order_id?: unknown; payment_id?: unknown }>(request);
  if (!body) return json({ error: 'corpo invalido' }, 400);

  let paymentId = typeof body.payment_id === 'string' ? body.payment_id.trim() : '';
  if (!paymentId) {
    const orderId = typeof body.order_id === 'string' ? body.order_id.trim() : '';
    if (!orderId) return json({ error: 'informe order_id ou payment_id' }, 400);
    const order = await getOrder(env.DB, orderId);
    if (!order) return json({ error: 'pedido nao encontrado' }, 404);
    paymentId = order.gateway_ref ?? '';
  }
  if (!paymentId) return json({ error: 'pedido sem cobranca' }, 409);

  const result = await confirmSandboxPayment(env, paymentId);
  if (!result.ok) return json({ error: result.error ?? 'falha ao confirmar' }, 502);

  return json({ ok: true, payment_id: paymentId, status: result.status ?? null });
};
