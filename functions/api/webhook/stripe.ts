/**
 * POST /api/webhook/stripe — Onda 2' (2026-12-09).
 *
 * Recebe os eventos da Stripe e decide o destino da peca:
 *
 *   checkout.session.completed              -> a peca vira `sold` (ou o pagamento e estornado)
 *   checkout.session.async_payment_succeeded -> idem (pagamento assincrono aprovado)
 *   checkout.session.expired                -> a peca volta a `available`
 *
 * Tres condicoes para confiar no evento:
 *   1. assinatura valida (HMAC-SHA256 do corpo cru, com janela anti-replay);
 *   2. evento novo (tabela `webhook_events` — reenvio da Stripe nao repete o efeito);
 *   3. a peca continua reservada por este pedido (se nao, o pagamento e estornado).
 *
 * **Formato do payload**: a Stripe entrega o evento em "snapshot" (objeto
 * completo) ou "thin" (so o id do objeto). Como isso depende da configuracao
 * do endpoint no painel, o handler nao confia no formato: se o objeto nao
 * vier completo, ele busca a sessao na API da Stripe antes de agir.
 *
 * O webhook responde 2xx sempre que o evento foi aceito, mesmo ja tendo sido
 * processado: a Stripe deve parar de reenviar.
 */

import type { Env } from '../../_lib/env';
import { json } from '../../_lib/env';
import {
  claimWebhookEvent,
  confirmSale,
  finishWebhookEvent,
  markOrder,
  releaseReservation,
  saveOrderCustomer,
} from '../../_lib/db';
import { exportarSeAutomatico } from '../../_lib/bling-export';
import {
  extractCollectedData,
  mapSessionObject,
  retrieveCheckoutSession,
  verifyStripeSignature,
  type StripeSession,
} from '../../_lib/stripe';
import { avisarComprador, avisarVenda } from '../../_lib/email';

/** Tolerancia da assinatura: 5 minutos (mesma politica da Stripe). */
const SIGNATURE_TOLERANCE_SECONDS = 300;

interface StripeEvent {
  id?: string;
  type?: string;
  data?: {
    object?: {
      id?: string;
      status?: string | null;
      payment_status?: string;
      payment_intent?: string | null;
      client_reference_id?: string | null;
      metadata?: Record<string, string> | null;
      /** Campos do comprador: os mesmos que a API devolve na sessao. */
      customer_email?: string | null;
      customer_details?: Record<string, unknown>;
      shipping_details?: Record<string, unknown>;
      collected_information?: Record<string, unknown>;
    };
  };
  /** Evento "thin": traz o id do objeto em `related_object`. */
  related_object?: { id?: string; type?: string; url?: string };
}

/** Recorte do payload para diagnostico (o corpo inteiro pode ter dados do cliente). */
function payloadSnippet(raw: string): string {
  return raw.length > 1200 ? `${raw.slice(0, 1200)}…` : raw;
}

/**
 * Devolve a sessao de checkout confiavel: usa o objeto do payload quando ele
 * vem completo e, caso contrario, busca na API da Stripe.
 */
async function resolveSession(env: Env, event: StripeEvent): Promise<StripeSession | null> {
  const obj = event.data?.object;
  const relatedId = event.related_object?.id ?? obj?.id;

  const temDados = Boolean(obj && (obj.payment_status !== undefined || obj.metadata !== undefined));
  if (temDados && obj) {
    // Mesmo mapeamento do caminho "thin": assim o comprador (nome, e-mail,
    // telefone e enderecos) chega ao pedido nos dois formatos de evento.
    const sessao = mapSessionObject(obj as unknown as Record<string, unknown>);
    return { ...sessao, id: obj.id ?? relatedId ?? sessao.id, url: null };
  }

  if (!relatedId || !env.STRIPE_SECRET_KEY) return null;

  try {
    return await retrieveCheckoutSession(env.STRIPE_SECRET_KEY, relatedId);
  } catch {
    return null;
  }
}

function metadata(session: StripeSession): { pieceId: string; orderId: string } | null {
  const meta = session.metadata ?? {};
  const pieceId = meta.piece_id;
  const orderId = meta.order_id ?? session.client_reference_id ?? undefined;
  if (!pieceId || !orderId) return null;
  return { pieceId, orderId };
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env, waitUntil }) => {
  const origem = new URL(request.url).origin;
  const secret = env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    return json({ error: 'webhook nao configurado', code: 'not_configured' }, 503);
  }

  const raw = await request.text();
  const header = request.headers.get('stripe-signature');
  if (!header) return json({ error: 'assinatura ausente' }, 400);

  const valid = await verifyStripeSignature(raw, header, secret, SIGNATURE_TOLERANCE_SECONDS);
  if (!valid) return json({ error: 'assinatura invalida' }, 400);

  let event: StripeEvent;
  try {
    event = JSON.parse(raw) as StripeEvent;
  } catch {
    return json({ error: 'payload invalido' }, 400);
  }

  const eventId = typeof event.id === 'string' ? event.id : '';
  if (!eventId) return json({ error: 'evento sem id' }, 400);

  const claim = await claimWebhookEvent(
    env.DB,
    eventId,
    'stripe',
    typeof event.type === 'string' ? event.type : null,
    payloadSnippet(raw),
    Date.now(),
  );
  // Ja processado com sucesso: responder 2xx para a Stripe parar de reenviar.
  if (claim.jaProcessado) return json({ received: true, duplicate: true });

  // A Stripe entrega eventos "thin" com prefixo `v1.` (ex.:
  // `v1.checkout.session.completed`) e eventos "snapshot" com o nome legado
  // (`checkout.session.completed`). Normalizamos para aceitar os dois.
  const tipo = String(event.type ?? '')
    .toLowerCase()
    .replace(/^v\d+\./, '');

  let resultado: Resultado;
  try {
    resultado = await processar(env, event, tipo, origem, waitUntil);
  } catch (erro) {
    // Falha inesperada: **nao** marca como processado. A Stripe reenvia e o
    // evento e' reprocessado de verdade (antes, o reenvio caia como duplicado
    // e a venda nunca fechava).
    await finishWebhookEvent(env.DB, eventId, Date.now(), descreverErro(erro));
    return json({ error: 'falha ao processar o evento', code: 'retry' }, 500);
  }

  if (resultado === 'retry') {
    await finishWebhookEvent(env.DB, eventId, Date.now(), 'sessao nao resolvida na API da Stripe');
    return json({ error: 'sessao nao resolvida', code: 'retry' }, 500);
  }

  await finishWebhookEvent(env.DB, eventId, Date.now(), null);
  return json({ received: true, ignorado: resultado === 'ignorar' ? true : undefined });
};

/** Desfecho do tratamento de um evento. */
type Resultado = 'ok' | 'ignorar' | 'retry';

/** Mensagem curta de um erro desconhecido, para o `last_error`. */
function descreverErro(erro: unknown): string {
  return erro instanceof Error ? erro.message : String(erro);
}

/**
 * Aplica o efeito do evento. Devolve `retry` quando a sessao **nao pode ser
 * lida** (rede, limite da API): nesse caso nao ha como saber se houve venda e o
 * certo e' pedir reenvio, nao engolir o evento.
 */
async function processar(
  env: Env,
  event: StripeEvent,
  tipo: string,
  origem: string,
  waitUntil: (promise: Promise<unknown>) => void,
): Promise<Resultado> {
  switch (tipo) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      return handleCompleted(env, event, origem, waitUntil);
    case 'checkout.session.expired':
      return handleExpired(env, event);
    default:
      // Eventos fora do escopo (ex.: `invoice.paid`) sao aceitos e ignorados.
      return 'ignorar';
  }
}

/** Pagamento confirmado: vende a peca ou deixa o pedido para conferencia. */
async function handleCompleted(
  env: Env,
  event: StripeEvent,
  origem: string,
  waitUntil: (promise: Promise<unknown>) => void,
): Promise<Resultado> {
  const session = await resolveSession(env, event);
  // Sem a sessao nao da para saber se houve venda: pede reenvio em vez de
  // registrar o evento como concluido.
  if (!session) return 'retry';
  if (session.payment_status && session.payment_status !== 'paid') return 'ignorar';

  const ids = metadata(session);
  if (!ids) return 'ignorar';

  // Nome, e-mail, telefone e os dois enderecos: gravados no pedido para o
  // atelie, e mostrados de volta ao comprador na pagina de status.
  const collected = extractCollectedData(session);
  await saveOrderCustomer(env.DB, ids.orderId, collected);

  const now = Date.now();
  const sold = await confirmSale(env.DB, ids.pieceId, ids.orderId, now);

  if (sold) {
    await markOrder(env.DB, ids.orderId, 'paid', session.payment_intent ?? null);
    // Aviso por e-mail para o atelie. Nao derruba o webhook se falhar.
    await avisarVenda(env, { orderId: ids.orderId, status: 'paid', origem });
    // Confirmacao para o comprador, no idioma que ele escolheu no site.
    await avisarComprador(env, ids.orderId, origem);
    // Onda C: cria contato + pedido no Bling sem segurar a resposta ao gateway.
    // O interruptor (`bling_export_auto`) e' checado dentro da funcao.
    waitUntil(exportarSeAutomatico(env, ids.orderId));
    return 'ok';
  }

  // A reserva nao e mais desta ordem (expirou ou a peca foi reservada por
  // outro comprador). O pagamento existe, mas a peca nao e mais de quem
  // pagou: **nao ha estorno automatico**. O pedido fica para o atelie
  // conferir e decidir — vender para quem pagou ou estornar a mao.
  await markOrder(env.DB, ids.orderId, 'paid_pending_review', session.payment_intent ?? null);
  await avisarVenda(env, { orderId: ids.orderId, status: 'paid_pending_review', origem });
  return 'ok';
}

/** A sessao expirou sem pagamento: devolve a peca. */
async function handleExpired(env: Env, event: StripeEvent): Promise<Resultado> {
  const session = await resolveSession(env, event);
  if (!session) return 'retry';

  const ids = metadata(session);
  if (!ids) return 'ignorar';

  const now = Date.now();
  await releaseReservation(env.DB, ids.pieceId, ids.orderId, now);
  await markOrder(env.DB, ids.orderId, 'expired');
  return 'ok';
}
