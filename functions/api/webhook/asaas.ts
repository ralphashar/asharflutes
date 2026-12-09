/**
 * Stub do webhook do Asaas — Onda 0.5 (2026-12-09).
 *
 * Por que existe: sem um arquivo de rota aqui, o Pages cairia no fallback de
 * arquivo estático e responderia 200 com o HTML do site. O Asaas trataria isso
 * como recebimento confirmado e o evento seria perdido. Este stub responde 501
 * (não 2xx), então o Asaas re tenta.
 *
 * A Onda 4 substitui este arquivo pelo handler real, validando o header
 * `asaas-access-token` em tempo constante. Não exigir Bearer/Basic Auth: o
 * Asaas não envia esse tipo de autenticação e responderia com erro.
 */

export const onRequest: PagesFunction = async () =>
  new Response(
    JSON.stringify({ ok: false, error: 'not_implemented', provider: 'asaas' }),
    {
      status: 501,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      },
    },
  );
