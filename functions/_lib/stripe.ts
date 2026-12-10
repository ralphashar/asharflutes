/**
 * Cliente da Stripe (API REST) — Onda 2' (2026-12-09).
 *
 * Sem SDK: a API e chamada por `fetch` com corpo `x-www-form-urlencoded` e a
 * assinatura do webhook e conferida com WebCrypto. Motivo: o SDK oficial da
 * Stripe e voltado para Node e exigiria `nodejs_compat`; aqui a superficie
 * usada e pequena (criar sessao, estornar) e a verificacao de assinatura e o
 * ponto que mais merece codigo proprio e auditavel.
 *
 * Preco: NUNCA vem do navegador. A sessao e criada com `price_data` inline,
 * usando o valor calculado no servidor a partir do D1 (BRL + cambio do dia +
 * spread). O preco nao existe na Stripe antes do checkout, e por isso nao ha
 * Price/Product para criar por peca.
 */

import { hmacSha256Hex, timingSafeEqual } from './gate';

const API = 'https://api.stripe.com/v1';

/**
 * Versao da API usada nos endpoints v2 (event destinations). A API v2 exige
 * a versao no header.
 */
const STRIPE_API_V2_VERSION = '2026-11-18.endive';

export interface StripeAddress {
  name?: string | null;
  line1?: string | null;
  line2?: string | null;
  city?: string | null;
  state?: string | null;
  postal_code?: string | null;
  country?: string | null;
}

export interface StripeSession {
  id: string;
  url: string | null;
  payment_status?: string;
  payment_intent?: string | null;
  client_reference_id?: string | null;
  metadata?: Record<string, string> | null;
  status?: string | null;
  customer_email?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  shipping?: StripeAddress | null;
  billing?: StripeAddress | null;
  /** Configuracao de coleta de endereco da sessao (diagnostico). */
  shipping_address_collection?: unknown;
  billing_address_collection?: string | null;
}

/** Dados do comprador coletados pelo gateway. */
export interface CollectedData {
  email: string | null;
  name: string | null;
  phone: string | null;
  shipping: StripeAddress | null;
  billing: StripeAddress | null;
}

/**
 * Extrai nome, e-mail, telefone e os dois enderecos da sessao.
 *
 * A Stripe entrega o endereco de entrega em `shipping_details` (formato
 * antigo) ou em `collected_information.shipping_details` (formato atual); o
 * endereco de faturamento vem em `customer_details.address`. Os dois sao
 * independentes — o de cobranca e o do cartao, o de entrega e o da remessa.
 */
export function extractCollectedData(session: StripeSession): CollectedData {
  const details = session.shipping ?? null;
  return {
    email: session.customer_email ?? null,
    name: session.customer_name ?? details?.name ?? null,
    phone: session.customer_phone ?? null,
    shipping: details,
    billing: session.billing ?? null,
  };
}

/**
 * Mapeia o objeto de sessao da Stripe para o nosso formato.
 *
 * Serve para **os dois** caminhos: o objeto que vem no payload do evento
 * ("snapshot") e o objeto que a API devolve ("thin"). A versao anterior
 * mapeava so o segundo — num evento "snapshot" os dados do comprador (nome,
 * e-mail, telefone e endereco) se perdiam, e o pedido ficava sem endereco.
 *
 * A Stripe entrega o endereco de entrega em `shipping_details` (formato
 * antigo) ou em `collected_information.shipping_details` (formato atual); o
 * endereco de faturamento vem em `customer_details.address`.
 */
export function mapSessionObject(data: Record<string, unknown>): StripeSession {
  const collected = (data.collected_information ?? {}) as Record<string, unknown>;
  const customerDetails = (data.customer_details ?? {}) as Record<string, unknown>;
  const shippingDetails =
    (data.shipping_details as StripeAddress | undefined) ??
    (collected.shipping_details as StripeAddress | undefined) ??
    null;
  const billingAddress = (customerDetails.address as StripeAddress | undefined) ?? null;
  const customerName =
    typeof customerDetails.name === 'string'
      ? customerDetails.name
      : (shippingDetails?.name ?? null);

  return {
    id: typeof data.id === 'string' ? data.id : '',
    url: typeof data.url === 'string' ? data.url : null,
    payment_status: typeof data.payment_status === 'string' ? data.payment_status : undefined,
    payment_intent: typeof data.payment_intent === 'string' ? data.payment_intent : null,
    client_reference_id:
      typeof data.client_reference_id === 'string' ? data.client_reference_id : null,
    metadata: (data.metadata as Record<string, string> | undefined) ?? null,
    status: typeof data.status === 'string' ? data.status : null,
    customer_email:
      typeof data.customer_email === 'string'
        ? data.customer_email
        : (customerDetails.email as string | undefined) ?? null,
    customer_name: customerName,
    customer_phone:
      typeof customerDetails.phone === 'string' ? customerDetails.phone : null,
    shipping: shippingDetails,
    billing: billingAddress,
    shipping_address_collection: data.shipping_address_collection ?? null,
    billing_address_collection:
      typeof data.billing_address_collection === 'string' ? data.billing_address_collection : null,
  };
}

/**
 * Le a sessao de checkout na Stripe.
 *
 * Necessaria porque a Stripe entrega o evento em dois formatos: "snapshot"
 * (o objeto inteiro vem no payload) e "thin" (vem so o id, e o objeto
 * precisa ser buscado). O handler usa esta funcao para nao depender do
 * formato escolhido no painel.
 */
export async function retrieveCheckoutSession(
  secretKey: string,
  sessionId: string,
): Promise<StripeSession | null> {
  const res = await fetch(`${API}/checkout/sessions/${encodeURIComponent(sessionId)}`, {
    headers: { authorization: `Bearer ${secretKey}` },
  });
  if (!res.ok) return null;
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!data || typeof data.id !== 'string') return null;

  return mapSessionObject(data);
}

/**
 * Paises aceitos no endereco de entrega.
 *
 * A Stripe coleta o endereco na propria pagina hospedada, o que evita um
 * formulario nosso antes do checkout. A lista cobre os publicos provaveis do
 * atelie (Brasil, America do Norte e Europa, mais Oceania e Japao).
 */
export const SHIPPING_COUNTRIES = [
  'BR', 'US', 'CA', 'MX', 'AR', 'CL', 'CO', 'PE',
  'PT', 'ES', 'FR', 'IT', 'DE', 'GB', 'IE', 'NL', 'BE', 'CH', 'AT', 'DK', 'SE', 'NO', 'FI',
  'AU', 'NZ', 'JP', 'KR', 'SG', 'AE', 'ZA',
];

export interface StripeSessionRequest {
  secretKey: string;
  orderId: string;
  pieceId: string;
  title: string;
  description: string;
  currency: 'usd' | 'eur';
  amount: number;
  expiresAtMs: number;
  origin: string;
  /** `locale` da tela hospedada da Stripe (pt-BR, en, fr, es, it). */
  locale?: string;
}

/** Cria a Checkout Session com o preco calculado no servidor. */
export async function createCheckoutSession(req: StripeSessionRequest): Promise<StripeSession> {
  const body = new URLSearchParams();
  body.set('mode', 'payment');
  body.set('line_items[0][price_data][currency]', req.currency);
  body.set('line_items[0][price_data][unit_amount]', String(req.amount));
  body.set('line_items[0][price_data][product_data][name]', req.title);
  if (req.description) body.set('line_items[0][price_data][product_data][description]', req.description);
  body.set('line_items[0][quantity]', '1');
  body.set('client_reference_id', req.orderId);
  body.set('metadata[piece_id]', req.pieceId);
  body.set('metadata[order_id]', req.orderId);
  // A tela de pagamento fala o idioma do comprador.
  if (req.locale) body.set('locale', req.locale);
  // Retorno para a pagina de status do pedido (nao para a vitrine).
  body.set('success_url', `${req.origin}/pedido?order=${encodeURIComponent(req.orderId)}`);
  body.set('cancel_url', `${req.origin}/pedido?order=${encodeURIComponent(req.orderId)}&cancelado=1`);
  body.set('expires_at', String(Math.floor(req.expiresAtMs / 1000)));
  body.set('payment_method_types[]', 'card');
  // Endereco de entrega (remessa) e de faturamento (cartao) sao campos
  // separados na pagina da Stripe — e e a Stripe que os coleta.
  for (const country of SHIPPING_COUNTRIES) {
    body.append('shipping_address_collection[allowed_countries][]', country);
  }
  body.set('billing_address_collection', 'required');
  body.set('phone_number_collection[enabled]', 'true');

  const res = await fetch(`${API}/checkout/sessions`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${req.secretKey}`,
      'content-type': 'application/x-www-form-urlencoded',
      // Se o navegador repetir o pedido, a Stripe devolve a mesma sessao.
      'idempotency-key': req.orderId,
    },
    body: body.toString(),
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const message =
      typeof data.error === 'object' && data.error !== null
        ? String((data.error as Record<string, unknown>).message ?? 'erro da stripe')
        : `HTTP ${res.status}`;
    throw new Error(`stripe: ${message}`);
  }

  return {
    id: String(data.id ?? ''),
    url: typeof data.url === 'string' ? data.url : null,
  };
}

/** Estorno integral (pagamento chegou depois da reserva ter expirado). */
export async function refundPayment(secretKey: string, paymentIntent: string, orderId: string): Promise<boolean> {
  if (!paymentIntent) return false;

  const body = new URLSearchParams();
  body.set('payment_intent', paymentIntent);
  body.set('reason', 'requested_by_customer');
  body.set('metadata[order_id]', orderId);

  const res = await fetch(`${API}/refunds`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${secretKey}`,
      'content-type': 'application/x-www-form-urlencoded',
      'idempotency-key': `refund-${orderId}`,
    },
    body: body.toString(),
  });

  return res.ok;
}

/**
 * Lista os endpoints de webhook da conta (diagnostico).
 *
 * Serve para conferir se `checkout.session.completed` esta inscrito: sem esse
 * evento, a venda nunca fecha — o webhook so avisaria expiracao.
 */
export async function listWebhookEndpoints(
  secretKey: string,
): Promise<{ ok: boolean; endpoints?: { id: string; url: string; events: string[]; status: string }[]; error?: string }> {
  const res = await fetch(`${API}/webhook_endpoints?limit=100`, {
    headers: { authorization: `Bearer ${secretKey}` },
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const message = typeof data.error === 'object' && data.error !== null
      ? String((data.error as Record<string, unknown>).message ?? `HTTP ${res.status}`)
      : `HTTP ${res.status}`;
    return { ok: false, error: message };
  }
  const lista = Array.isArray(data.data) ? (data.data as Record<string, unknown>[]) : [];
  return {
    ok: true,
    endpoints: lista.map((e) => ({
      id: String(e.id ?? ''),
      url: String(e.url ?? ''),
      events: Array.isArray(e.enabled_events) ? (e.enabled_events as string[]) : [],
      status: String(e.status ?? ''),
    })),
  };
}

/**
 * Lista os destinos de evento da API v2 (o modelo novo do painel da Stripe).
 *
 * Endpoints criados no painel atual aparecem em `/v2/event_destinations`; a
 * lista antiga (`/v1/webhook_endpoints`) so traz os endpoints legados.
 */
export async function listEventDestinations(
  secretKey: string,
): Promise<{
  ok: boolean;
  destinations?: { id: string; name: string; url: string; events: string[]; status: string }[];
  error?: string;
}> {
  const res = await fetch('https://api.stripe.com/v2/core/event_destinations?limit=100', {
    headers: {
      authorization: `Bearer ${secretKey}`,
      'stripe-version': STRIPE_API_V2_VERSION,
    },
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const message =
      typeof data.error === 'object' && data.error !== null
        ? String((data.error as Record<string, unknown>).message ?? `HTTP ${res.status}`)
        : `HTTP ${res.status}`;
    return { ok: false, error: message };
  }
  const lista = Array.isArray(data.data) ? (data.data as Record<string, unknown>[]) : [];
  return {
    ok: true,
    destinations: lista.map((d) => ({
      id: String(d.id ?? ''),
      name: String(d.name ?? ''),
      url: String(d.url ?? ''),
      events: Array.isArray(d.enabled_events) ? (d.enabled_events as string[]) : [],
      status: String(d.status ?? ''),
    })),
  };
}

/**
 * Altera os eventos inscritos de um destino (sem trocar o segredo de
 * assinatura: o segredo e por destino, nao por inscricao).
 */
export async function updateEventDestination(
  secretKey: string,
  destinationId: string,
  enabledEvents: string[],
): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(`https://api.stripe.com/v2/core/event_destinations/${encodeURIComponent(destinationId)}`, {
    method: 'PATCH',
    headers: {
      authorization: `Bearer ${secretKey}`,
      'stripe-version': STRIPE_API_V2_VERSION,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ enabled_events: enabledEvents }),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const message =
      typeof data.error === 'object' && data.error !== null
        ? String((data.error as Record<string, unknown>).message ?? `HTTP ${res.status}`)
        : `HTTP ${res.status}`;
    return { ok: false, error: message };
  }
  return { ok: true };
}

/**
 * Confere a assinatura do webhook.
 *
 * A Stripe assina `t=<timestamp>,v1=<hmac>` onde o HMAC e de
 * `<timestamp>.<corpo cru>`. A tolerancia de tempo evita replay de um evento
 * antigo capturado.
 */
export async function verifyStripeSignature(
  payload: string,
  header: string,
  secret: string,
  toleranceSeconds: number,
): Promise<boolean> {
  let timestamp = '';
  const signatures: string[] = [];

  for (const part of header.split(',')) {
    const index = part.indexOf('=');
    if (index <= 0) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key === 't') timestamp = value;
    if (key === 'v1' && value) signatures.push(value);
  }

  if (!timestamp || signatures.length === 0) return false;

  const issuedAt = Number(timestamp);
  if (!Number.isFinite(issuedAt)) return false;
  if (Math.abs(Date.now() / 1000 - issuedAt) > toleranceSeconds) return false;

  const expected = await hmacSha256Hex(secret, `${timestamp}.${payload}`);
  return signatures.some((signature) => timingSafeEqual(signature, expected));
}
