/**
 * POST /api/admin/buyer-email — Onda 2.8 (2026-12-10).
 *
 * Reenvia a confirmacao de pedido ao comprador, a mao.
 *
 * Quando o e-mail automatico falha (caixa cheia, filtro, dominio recusando),
 * o atelie precisa de uma saida: este endpoint reenvia a confirmacao no mesmo
 * idioma do comprador e registra o novo resultado em `buyer_notified_at` /
 * `buyer_notified_error`.
 *
 * O idioma nao muda: e o que o comprador escolheu no site (campo `lang` do
 * pedido). Para mandar em outro idioma, é preciso um pedido novo.
 *
 * Protegido como o resto do painel (sessao do admin + header anti-CSRF).
 */

import type { Env } from '../../_lib/env';
import { json, readJson } from '../../_lib/env';
import { requireAdmin } from '../../_lib/admin-auth';
import { getOrder } from '../../_lib/db';
import { avisarComprador } from '../../_lib/email';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const origem = new URL(request.url).origin;
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const body = await readJson<{ order_id?: unknown }>(request);
  const orderId = typeof body?.order_id === 'string' ? body.order_id.trim() : '';
  if (!orderId) return json({ error: 'order_id obrigatorio' }, 400);

  const order = await getOrder(env.DB, orderId);
  if (!order) return json({ error: 'pedido nao encontrado' }, 404);
  if (!order.customer_email) return json({ error: 'o pedido nao tem e-mail do comprador' }, 409);

  const resultado = await avisarComprador(env, orderId, origem);
  if (!resultado.ok) {
    return json({ error: resultado.error ?? 'falha no envio', lang: order.lang ?? null }, 502);
  }

  return json({
    ok: true,
    message_id: resultado.messageId ?? null,
    lang: order.lang ?? null,
    para: order.customer_email,
  });
};
