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
import { PIECE_ID_RE } from '../_lib/db';
import { iniciarCheckoutStripe } from '../_lib/checkout-flow';
import { normalizeLang } from '../_lib/lang';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if ((env.CHECKOUT_STRIPE ?? 'on').toLowerCase() === 'off') {
    return json({ error: 'checkout desativado', code: 'checkout_off' }, 501);
  }

  const body = await readJson<{ piece_id?: unknown; currency?: unknown; lang?: unknown }>(request);
  if (!body) return json({ error: 'corpo invalido' }, 400);

  const pieceId = typeof body.piece_id === 'string' ? body.piece_id.trim() : '';
  const currency = typeof body.currency === 'string' ? body.currency.trim().toLowerCase() : '';
  const lang = normalizeLang(body.lang);

  if (!PIECE_ID_RE.test(pieceId)) return json({ error: 'peca invalida' }, 400);
  if (currency === 'brl') {
    // O BRL e so para compra no Brasil (CPF/CNPJ, Pix, frete nacional).
    // Um comprador internacional paga em USD/EUR — e assim a operacao cobra
    // o spread do cambio, como deve ser.
    if (lang !== 'pt') {
      return json({ error: 'a compra em BRL e so para o Brasil', code: 'brl_only_pt' }, 400);
    }
    // O BRL passa pelo formulario de dados do comprador (o Checkout hospedado
    // do Asaas nao coleta endereco). O site leva para a nossa pagina.
    if ((env.CHECKOUT_ASAAS ?? 'on').toLowerCase() === 'off') {
      return json({ error: 'checkout em BRL desativado', code: 'checkout_off' }, 501);
    }
    return json({
      mode: 'form',
      url: `/checkout/brl?peca=${encodeURIComponent(pieceId)}&lang=${encodeURIComponent(lang)}`,
      piece_id: pieceId,
      lang,
    });
  }
  if (currency !== 'usd' && currency !== 'eur') return json({ error: 'moeda invalida' }, 400);

  if (!env.STRIPE_SECRET_KEY) {
    return json({ error: 'Stripe nao configurado', code: 'stripe_not_configured' }, 503);
  }

  // Toda a compra (preco no servidor, reserva atomica e sessao de pagamento)
  // vive em `_lib/checkout-flow.ts`, compartilhado com a rota GET /comprar.
  const resultado = await iniciarCheckoutStripe(env, {
    pieceId,
    currency,
    origin: new URL(request.url).origin,
    lang,
  });

  if (!resultado.ok) {
    return json(
      {
        error: resultado.error,
        code: resultado.code ?? 'checkout_error',
        piece_status: resultado.pieceStatus ?? null,
      },
      resultado.status,
    );
  }

  return json({
    mode: 'redirect',
    url: resultado.url,
    order_id: resultado.orderId,
    currency: resultado.currency,
    amount: resultado.amount,
    expires_at: Math.floor(resultado.expiresAt / 1000),
  });
};
