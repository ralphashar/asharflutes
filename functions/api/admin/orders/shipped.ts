/**
 * POST /api/admin/orders/shipped — Onda 4.3 (2026-12-11).
 *
 * Marca o pedido como enviado e dispara o **e-mail de rastreio** ao comprador
 * (no idioma da compra). Sem `tracking_url` nao envia: o e-mail prometeria um
 * acompanhamento que o comprador nao tem.
 *
 * Idempotente por natureza: reenviar o e-mail so atualiza
 * `shipped_notified_at` / `shipped_notified_error` — o texto e' o mesmo e o
 * comprador recebe de novo, o que e' justamente o que o atelie quer quando o
 * primeiro envio falhou.
 */

import type { Env } from '../../../_lib/env';
import { json, readJson } from '../../../_lib/env';
import { requireAdmin } from '../../../_lib/admin-auth';
import { getOrder, markOrderShipped } from '../../../_lib/db';
import { avisarRastreio } from '../../../_lib/email';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const corpo = await readJson<{ order_id?: unknown }>(request);
  if (!corpo || typeof corpo.order_id !== 'string' || !corpo.order_id.startsWith('ASHAR-')) {
    return json({ error: 'order_id invalido' }, 400);
  }

  const order = await getOrder(env.DB, corpo.order_id.trim());
  if (!order) return json({ error: 'pedido nao encontrado' }, 404);

  if (order.status !== 'paid') {
    return json({ error: `pedido com status "${order.status}" nao pode ser marcado como enviado` }, 400);
  }
  if (!order.tracking_url) {
    return json({ error: 'salve o link de rastreio antes de avisar o comprador' }, 400);
  }

  const origem = new URL(request.url).origin;
  await markOrderShipped(env.DB, order.id, Date.now());
  const resultado = await avisarRastreio(env, order.id, origem);

  return json(
    {
      ok: resultado.ok,
      enviado: resultado.ok,
      para: order.customer_email,
      erro: resultado.ok ? null : (resultado.error ?? 'falha ao enviar'),
      tracking_url: order.tracking_url,
    },
    resultado.ok ? 200 : 502,
  );
};
