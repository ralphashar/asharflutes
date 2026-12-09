/**
 * Stub do webhook da Stripe — Onda 0.5 (2026-12-09).
 *
 * Por que existe: sem um arquivo de rota aqui, o Pages cairia no fallback de
 * arquivo estático e responderia 200 com o HTML do site. A Stripe trataria isso
 * como entrega bem-sucedida e o evento seria perdido. Este stub responde 501
 * (não 2xx), então a Stripe re tenta e nada é marcado como entregue.
 *
 * A Onda 4 substitui este arquivo pelo handler real, com verificação de
 * assinatura HMAC-SHA256 do header Stripe-Signature e janela anti-replay.
 */

export const onRequest: PagesFunction = async () =>
  new Response(
    JSON.stringify({ ok: false, error: 'not_implemented', provider: 'stripe' }),
    {
      status: 501,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      },
    },
  );
