/**
 * POST /api/webhook/asaas — Onda 3' (2026-12-09).
 *
 * Mesmo contrato do plugin `canto-assinaturas`: o token vem no header
 * `asaas-access-token` e e comparado em tempo constante. Sem token valido,
 * nada acontece. Nao exigir Bearer/Basic Auth: o Asaas nao envia esse tipo de
 * autenticacao.
 *
 * Eventos tratados:
 *   CHECKOUT_PAID              -> a peca vira `sold` (ou o pedido fica em
 *                                 conferencia, sem estorno automatico)
 *   CHECKOUT_CANCELED/EXPIRED  -> a peca volta ao acervo
 *   PAYMENT_CONFIRMED/RECEIVED -> idem (a cobranca criada pelo Checkout)
 *   PAYMENT_DELETED/OVERDUE    -> a peca volta ao acervo
 *   PAYMENT_REFUNDED           -> pagamento devolvido; a peca volta
 *
 * O pedido e localizado pelo `externalReference`, que gravamos como o id do
 * nosso pedido (ASHAR-042-XXXXXXXX) — tanto no Checkout quanto na cobranca.
 *
 * Idempotencia: a chave e o `id` do evento (documentacao do Asaas: "Utilize-o
 * para idempotencia"). A entrega e at-least-once, entao o mesmo evento pode
 * chegar mais de uma vez.
 */

import type { Env } from '../../_lib/env';
import { json } from '../../_lib/env';
import {
  claimWebhookEvent,
  confirmSale,
  finishWebhookEvent,
  markOrder,
  releaseReservation,
  setOrderPaymentMethod,
} from '../../_lib/db';
import { timingSafeEqual } from '../../_lib/gate';
import { avisarComprador, avisarVenda } from '../../_lib/email';
import { exportarSeAutomatico } from '../../_lib/bling-export';

interface AsaasEvent {
  id?: string;
  event?: string;
  checkout?: {
    id?: string;
    status?: string;
    externalReference?: string;
    customer?: string;
    items?: { name?: string; value?: number; quantity?: number }[];
  };
  payment?: {
    id?: string;
    externalReference?: string;
    status?: string;
    value?: number;
    customer?: string;
    /** PIX | CREDIT_CARD | BOLETO — o Asaas informa o metodo na cobranca. */
    billingType?: string;
  };
}

function tokenValido(recebido: string | null, esperado: string | undefined): boolean {
  if (!recebido || !esperado) return false;
  if (recebido.length !== esperado.length) return false;
  return timingSafeEqual(recebido, esperado);
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env, waitUntil }) => {
  const origem = new URL(request.url).origin;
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
  if (!evento) return json({ error: 'evento sem nome' }, 400);

  const checkout = payload.checkout;
  const payment = payload.payment;
  const objeto = checkout ?? payment;
  if (!objeto?.id) return json({ error: 'evento sem objeto' }, 400);

  const orderId = String(objeto.externalReference ?? '').trim();
  if (!orderId.startsWith('ASHAR-')) {
    // Evento de outra integracao (ou sem pedido nosso): aceito e ignorado.
    return json({ received: true, ignored: 'sem_pedido' });
  }

  // Chave de idempotencia: o id do evento, quando vem; senao o par
  // (objeto, evento).
  const chave = String(payload.id ?? '').trim() || `${objeto.id}:${evento}`;
  const claim = await claimWebhookEvent(
    env.DB,
    chave,
    'asaas',
    evento,
    JSON.stringify({ objeto_id: objeto.id, order_id: orderId }),
    Date.now(),
  );
  // Ja processado com sucesso: 2xx para o Asaas parar de reenviar.
  if (claim.jaProcessado) return json({ received: true, duplicate: true });

  const pieceId = orderId.split('-')[1] ?? '';
  const now = Date.now();

  // O evento so vira "processado" depois do efeito aplicado. Se algo estourar,
  // a resposta e' 5xx e o reenvio do Asaas reprocessa de verdade (antes o
  // reenvio caia como duplicado e a venda nao fechava).
  try {
    const resposta = await processarEvento(env, evento, orderId, pieceId, payment, origem, now, waitUntil);
    await finishWebhookEvent(env.DB, chave, Date.now(), null);
    return resposta;
  } catch (erro) {
    await finishWebhookEvent(
      env.DB,
      chave,
      Date.now(),
      erro instanceof Error ? erro.message : String(erro),
    );
    return json({ error: 'falha ao processar o evento', code: 'retry' }, 500);
  }
};

/**
 * Aplica o efeito de um evento do Asaas.
 *
 * Fica fora da rota porque quem chama e' responsavel por marcar o evento como
 * processado (ou como falho, para o Asaas reenviar). Erro aqui sobe — engolir
 * falha era o que deixava venda paga sem fechar.
 */
async function processarEvento(
  env: Env,
  evento: string,
  orderId: string,
  pieceId: string,
  payment: AsaasEvent['payment'],
  origem: string,
  now: number,
  waitUntil: (promise: Promise<unknown>) => void,
): Promise<Response> {
  if (evento === 'CHECKOUT_PAID' || evento === 'PAYMENT_CONFIRMED' || evento === 'PAYMENT_RECEIVED') {
    // Metodo real (o Checkout do Asaas deixa o comprador escolher entre PIX e
    // cartao; sem gravar aqui, a exportacao nao sabe qual forma usar no Bling).
    const metodo = String(payment?.billingType ?? '').toUpperCase();
    await setOrderPaymentMethod(
      env.DB,
      orderId,
      metodo === 'PIX' ? 'pix' : metodo === 'CREDIT_CARD' ? 'cartao' : null,
    );

    const sold = pieceId ? await confirmSale(env.DB, pieceId, orderId, now) : false;
    if (sold) {
      await markOrder(env.DB, orderId, 'paid');
      // Aviso por e-mail para o atelie. Nao derruba o webhook se falhar.
      await avisarVenda(env, { orderId: orderId, status: 'paid', origem });
      // Confirmacao para o comprador, no idioma que ele escolheu no site.
      await avisarComprador(env, orderId, origem);
      // Onda C: cria contato + pedido no Bling sem segurar a resposta ao Asaas.
      waitUntil(exportarSeAutomatico(env, orderId));
    } else {
      // Pagamento confirmado sem reserva valida: fica para o atelie decidir.
      // Nao ha estorno automatico.
      await markOrder(env.DB, orderId, 'paid_pending_review');
      await avisarVenda(env, { orderId: orderId, status: 'paid_pending_review', origem });
    }
    return json({ received: true, sold });
  }

  if (
    evento === 'CHECKOUT_CANCELED' ||
    evento === 'CHECKOUT_EXPIRED' ||
    evento === 'PAYMENT_DELETED' ||
    evento === 'PAYMENT_OVERDUE' ||
    evento === 'PAYMENT_CANCELLED'
  ) {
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
}

export const onRequestGet: PagesFunction<Env> = async () =>
  json({ ok: false, error: 'not_implemented', provider: 'asaas' }, 501);
