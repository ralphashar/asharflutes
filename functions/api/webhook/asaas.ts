/**
 * POST /api/webhook/asaas — Onda 3' (2026-12-09).
 *
 * Mesmo contrato do plugin `canto-assinaturas`: o token vem no header
 * `asaas-access-token` e e comparado em tempo constante. Sem token valido,
 * nada acontece. Nao exigir Bearer/Basic Auth: o Asaas nao envia esse tipo de
 * autenticacao.
 *
 * Eventos tratados:
 *   PAYMENT_CONFIRMED / PAYMENT_RECEIVED -> a peca vira `sold` (ou o pedido
 *                                            fica em conferencia, sem estorno automatico)
 *   PAYMENT_DELETED / PAYMENT_OVERDUE    -> a peca volta ao acervo
 *   PAYMENT_REFUNDED                     -> pagamento devolvido; a peca volta
 *
 * O pedido e localizado pelo `externalReference`, que gravamos como o id do
 * nosso pedido (ASHAR-042-XXXXXXXX).
 */

import type { Env } from '../../_lib/env';
import { json } from '../../_lib/env';
import {
  confirmSale,
  markOrder,
  registerWebhookEvent,
  releaseReservation,
} from '../../_lib/db';
import { timingSafeEqual } from '../../_lib/gate';

interface AsaasEvent {
  id?: string;
  event?: string;
  payment?: {
    id?: string;
    externalReference?: string;
    status?: string;
    value?: number;
    billingType?: string;
    dueDate?: string;
    customer?: string;
  };
}

function tokenValido(recebido: string | null, esperado: string | undefined): boolean {
  if (!recebido || !esperado) return false;
  if (recebido.length !== esperado.length) return false;
  return timingSafeEqual(recebido, esperado);
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const esperado = env.ASAAS_WEBHOOK_TOKEN;
  if (!esperado) return json({ error: 'webhook nao configurado', code: 'not_configured' }, 503);

  const recebido = request.headers.get('asaas-access-token');
  if (!tokenValido(recebido, esperado)) {
    return json({ error: 'token invalido' }, 403);
  }

  let payload: AsaasEvent;
  try {
    payload = (await request.json()) as AsaasEvent;
  } catch {
    return json({ error: 'payload invalido' }, 400);
  }

  const evento = String(payload.event ?? '').toUpperCase();
  const payment = payload.payment;
  if (!evento || !payment?.id) return json({ error: 'evento incompleto' }, 400);

  const orderId = String(payment.externalReference ?? '').trim();
  if (!orderId.startsWith('ASHAR-')) {
    // Evento de outra integracao (ou sem pedido nosso): aceito e ignorado.
    return json({ received: true, ignored: 'sem_pedido' });
  }

  // Idempotencia: o par (pagamento, evento) so produz efeito uma vez.
  const chave = `${payment.id}:${evento}`;
  const isNew = await registerWebhookEvent(
    env.DB,
    chave,
    'asaas',
    evento,
    JSON.stringify({ payment_id: payment.id, order_id: orderId }),
    Date.now(),
  );
  if (!isNew) return json({ received: true, duplicate: true });

  const pieceId = orderId.split('-')[1] ?? '';
  const now = Date.now();

  if (evento === 'PAYMENT_CONFIRMED' || evento === 'PAYMENT_RECEIVED') {
    const sold = pieceId ? await confirmSale(env.DB, pieceId, orderId, now) : false;
    if (sold) {
      await markOrder(env.DB, orderId, 'paid');
    } else {
      // Pagamento confirmado sem reserva valida: fica para o atelie decidir.
      // Nao ha estorno automatico.
      await markOrder(env.DB, orderId, 'paid_pending_review');
    }
    return json({ received: true, sold });
  }

  if (evento === 'PAYMENT_DELETED' || evento === 'PAYMENT_OVERDUE' || evento === 'PAYMENT_CANCELLED') {
    if (pieceId) await releaseReservation(env.DB, pieceId, orderId, now);
    await markOrder(env.DB, orderId, 'expired');
    return json({ received: true, released: true });
  }

  if (evento === 'PAYMENT_REFUNDED') {
    if (pieceId) await releaseReservation(env.DB, pieceId, orderId, now);
    await markOrder(env.DB, orderId, 'refunded');
    return json({ received: true, refunded: true });
  }

  return json({ received: true, event: evento });
};

export const onRequestGet: PagesFunction<Env> = async () =>
  json({ ok: false, error: 'not_implemented', provider: 'asaas' }, 501);
