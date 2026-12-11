/**
 * Fluxo de checkout da Stripe — Onda 2' (2026-12-09).
 *
 * Concentra o que `POST /api/checkout` e `GET /comprar` fazem: validar a peca,
 * calcular o preco no servidor, reservar a peca e criar a sessao de checkout.
 *
 * O preco NUNCA vem do navegador: o valor sai do D1 (preco em BRL) convertido
 * com o cambio do dia e o spread configurado no painel.
 */

import type { Env } from './env';
import {
  getPiece,
  insertOrder,
  markOrder,
  releaseExpiredReservations,
  releaseReservation,
  reservePiece,
  setOrderGatewayRef,
} from './db';
import { computePrices, getDailyRates, getSpread } from './pricing';
import { createCheckoutSession } from './stripe';
import { normalizeLang, stripeLocale } from './lang';

export type CheckoutFlowResult =
  | { ok: true; url: string; orderId: string; amount: number; currency: string; expiresAt: number }
  | { ok: false; status: number; error: string; code?: string; pieceStatus?: string };

/** Janela de reserva: mesmo prazo do `expires_at` da sessao da Stripe. */
export const RESERVE_TTL_MS = 35 * 60 * 1000;

export async function iniciarCheckoutStripe(
  env: Env,
  params: { pieceId: string; currency: 'usd' | 'eur'; origin: string; lang?: string | null },
): Promise<CheckoutFlowResult> {
  const { pieceId, currency, origin } = params;
  const lang = normalizeLang(params.lang);

  const now = Date.now();
  await releaseExpiredReservations(env.DB, now);

  const piece = await getPiece(env.DB, pieceId);
  if (!piece) return { ok: false, status: 404, error: 'peca nao encontrada' };
  if (piece.status !== 'available') {
    return {
      ok: false,
      status: 409,
      error: 'peca indisponivel',
      code: 'unavailable',
      pieceStatus: piece.status,
    };
  }

  const [fx, spread] = await Promise.all([getDailyRates(env.DB, env, now), getSpread(env.DB, env)]);
  const prices = computePrices(piece.price_brl, fx, spread);
  const amount = currency === 'usd' ? prices.usd : prices.eur;
  if (!amount || amount <= 0) {
    return { ok: false, status: 503, error: 'cambio indisponivel no momento', code: 'no_fx' };
  }

  const orderId = `ASHAR-${piece.id}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const expiresAt = now + RESERVE_TTL_MS;

  const reservado = await reservePiece(env.DB, piece.id, orderId, expiresAt, now);
  if (!reservado) {
    return { ok: false, status: 409, error: 'peca indisponivel', code: 'unavailable' };
  }

  await insertOrder(env.DB, {
    id: orderId,
    pieceId: piece.id,
    currency,
    amount,
    gateway: 'stripe',
    expiresAt,
    now,
    lang,
    // O preco base em BRL do dia da venda, sem o spread: e' esse valor que o
    // pedido no Bling deve carregar (o cambio muda e nao se recalcula depois).
    amountBaseBrl: prices.brl,
  });

  let session;
  try {
    session = await createCheckoutSession({
      secretKey: env.STRIPE_SECRET_KEY ?? '',
      orderId,
      pieceId: piece.id,
      title: `${piece.title_pt} — Opus #${piece.id}`,
      description: [piece.type_label, piece.length, piece.tuning].filter(Boolean).join(' · '),
      currency,
      amount,
      expiresAtMs: expiresAt,
      origin,
      locale: stripeLocale(lang),
    });
  } catch {
    await releaseReservation(env.DB, piece.id, orderId, now);
    await markOrder(env.DB, orderId, 'expired');
    return { ok: false, status: 502, error: 'nao foi possivel iniciar o pagamento' };
  }

  if (!session.url) {
    await releaseReservation(env.DB, piece.id, orderId, now);
    await markOrder(env.DB, orderId, 'expired');
    return { ok: false, status: 502, error: 'a Stripe nao devolveu a url de pagamento' };
  }

  await setOrderGatewayRef(env.DB, orderId, session.id);

  return { ok: true, url: session.url, orderId, amount, currency, expiresAt };
}
