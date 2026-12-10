/**
 * POST /api/checkout — Onda 2' (2026-12-09).
 *
 * Compra de uma peca unica em USD ou EUR (Stripe). BRL fica para a Onda 3'
 * (Asaas) e responde 501.
 *
 * Regra central: **o preco vem do servidor**. O navegador manda apenas o id da
 * peca e a moeda; o valor e recalculado aqui a partir do D1 (preco em BRL +
 * cambio do dia + spread). Se os dois discordarem, quem cobra e o servidor.
 *
 * A peca e reservada ANTES da sessao de pagamento: a reserva e uma unica
 * instrucao condicional (`UPDATE ... WHERE status = 'available'`), entao dois
 * compradores simultaneos nao passam juntos. Se a criacao da sessao falhar, a
 * reserva e devolvida na hora.
 */

import type { Env } from '../_lib/env';
import { json, readJson } from '../_lib/env';
import {
  getPiece,
  insertOrder,
  markOrder,
  releaseExpiredReservations,
  releaseReservation,
  reservePiece,
  setOrderGatewayRef,
} from '../_lib/db';
import { computePrices, getDailyRates, getSpread } from '../_lib/pricing';
import { createCheckoutSession } from '../_lib/stripe';

/**
 * Validade da reserva. A Stripe aceita `expires_at` de 30 minutos a 24 horas;
 * usamos 35 minutos para ficar acima do minimo mesmo com o atraso entre a
 * criacao da sessao e o registro.
 */
export const RESERVE_TTL_MS = 35 * 60 * 1000;

const PIECE_ID_RE = /^\d{3}$/;

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if ((env.CHECKOUT_STRIPE ?? 'on').toLowerCase() === 'off') {
    return json({ error: 'checkout desativado', code: 'checkout_off' }, 501);
  }

  const body = await readJson<{ piece_id?: unknown; currency?: unknown }>(request);
  if (!body) return json({ error: 'corpo invalido' }, 400);

  const pieceId = typeof body.piece_id === 'string' ? body.piece_id.trim() : '';
  const currency = typeof body.currency === 'string' ? body.currency.trim().toLowerCase() : '';

  if (!PIECE_ID_RE.test(pieceId)) return json({ error: 'peca invalida' }, 400);
  if (currency === 'brl') {
    // O BRL passa pelo formulario de dados do comprador (o Asaas nao coleta
    // endereco na Fatura hospedada). O site leva para a nossa pagina.
    if ((env.CHECKOUT_ASAAS ?? 'on').toLowerCase() === 'off') {
      return json({ error: 'checkout em BRL desativado', code: 'checkout_off' }, 501);
    }
    return json({
      mode: 'form',
      url: `/checkout/brl?peca=${encodeURIComponent(pieceId)}`,
      piece_id: pieceId,
    });
  }
  if (currency !== 'usd' && currency !== 'eur') return json({ error: 'moeda invalida' }, 400);

  if (!env.STRIPE_SECRET_KEY) {
    return json({ error: 'Stripe nao configurado', code: 'stripe_not_configured' }, 503);
  }

  const now = Date.now();
  await releaseExpiredReservations(env.DB, now);

  const piece = await getPiece(env.DB, pieceId);
  if (!piece) return json({ error: 'peca nao encontrada' }, 404);
  if (piece.status !== 'available') {
    return json({ error: 'peca indisponivel', code: 'unavailable' }, 409);
  }

  const [fx, spread] = await Promise.all([getDailyRates(env.DB, env, now), getSpread(env.DB, env)]);
  const prices = computePrices(piece.price_brl, fx, spread);
  const amount = currency === 'usd' ? prices.usd : prices.eur;
  if (!amount || amount <= 0) {
    return json({ error: 'cambio indisponivel no momento', code: 'no_fx' }, 503);
  }

  const orderId = `ASHAR-${piece.id}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const expiresAt = now + RESERVE_TTL_MS;

  const reserved = await reservePiece(env.DB, piece.id, orderId, expiresAt, now);
  if (!reserved) {
    return json({ error: 'peca indisponivel', code: 'unavailable' }, 409);
  }

  await insertOrder(env.DB, {
    id: orderId,
    pieceId: piece.id,
    currency,
    amount,
    gateway: 'stripe',
    expiresAt,
    now,
  });

  let session;
  try {
    session = await createCheckoutSession({
      secretKey: env.STRIPE_SECRET_KEY,
      orderId,
      pieceId: piece.id,
      title: `${piece.title_pt} — Opus #${piece.id}`,
      description: [piece.type_label, piece.length, piece.tuning].filter(Boolean).join(' · '),
      currency,
      amount,
      expiresAtMs: expiresAt,
      origin: new URL(request.url).origin,
    });
  } catch {
    // Falha ao falar com a Stripe: a peca volta ao ar, sem reserva pendente.
    await releaseReservation(env.DB, piece.id, orderId, now);
    await markOrder(env.DB, orderId, 'expired');
    return json({ error: 'nao foi possivel iniciar o pagamento', code: 'gateway_error' }, 502);
  }

  if (!session.url) {
    await releaseReservation(env.DB, piece.id, orderId, now);
    await markOrder(env.DB, orderId, 'expired');
    return json({ error: 'gateway nao devolveu a url de pagamento', code: 'gateway_error' }, 502);
  }

  await setOrderGatewayRef(env.DB, orderId, session.id);

  return json({
    mode: 'redirect',
    url: session.url,
    order_id: orderId,
    currency,
    amount,
    expires_at: Math.floor(expiresAt / 1000),
  });
};
