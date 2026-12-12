/**
 * GET /comprar?peca=042&moeda=usd&lang=pt — Onda 2' (2026-12-09).
 *
 * Link de compra direto: cria a sessao de checkout da Stripe e redireciona o
 * navegador para a pagina da Stripe.
 *
 * Existe por dois motivos:
 * 1. a URL da Stripe tem um fragmento `#fid...` (o segredo do checkout) que se
 *    perde quando a pessoa copia e cola — um link nosso nao sofre disso;
 * 2. serve como link de compra para enviar por e-mail ou WhatsApp.
 *
 * `lang` e o idioma escolhido pelo comprador: define o idioma da tela da
 * Stripe e do e-mail de confirmacao que ele recebe.
 *
 * A peca e reservada antes da sessao; se a Stripe recusar, a reserva e devolvida.
 */

import type { Env } from './_lib/env';
import { PIECE_ID_RE } from './_lib/db';
import { iniciarCheckoutStripe } from './_lib/checkout-flow';
import { normalizeLang } from './_lib/lang';

const HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'x-robots-tag': 'noindex, nofollow',
  'referrer-policy': 'no-referrer',
};

function paginaErro(titulo: string, mensagem: string): string {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${titulo} — Ashar Flutes</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #0e0e0e; color: #e8e2d6;
         font: 16px/1.6 system-ui, sans-serif; }
  main { width: min(38rem, 92vw); }
  .marca { font-size: .72rem; letter-spacing: .3em; text-transform: uppercase; color: #d9a95c; }
  h1 { font-family: Georgia, serif; font-weight: 400; font-size: 1.6rem; margin: .6rem 0 1rem; }
  p { color: #b9b2a4; }
  a.botao { display: inline-block; margin-top: 1.2rem; padding: .7rem 1.2rem; border-radius: 10px; background: #d9a95c;
            color: #17150f; text-decoration: none; font-weight: 600; font-size: .85rem; letter-spacing: .06em; text-transform: uppercase; }
</style>
</head>
<body>
<main>
  <span class="marca">Ashar Flutes · Atelier</span>
  <h1>${titulo}</h1>
  <p>${mensagem}</p>
  <a class="botao" href="/">Voltar à coleção</a>
</main>
</body>
</html>`;
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const pieceId = (url.searchParams.get('peca') ?? '').trim();
  const moedaRaw = (url.searchParams.get('moeda') ?? 'usd').trim().toLowerCase();
  const currency = moedaRaw === 'eur' ? 'eur' : 'usd';

  if (!PIECE_ID_RE.test(pieceId)) {
    return new Response(paginaErro('Link inválido', 'Este link de compra não informa qual peça.'), {
      status: 400,
      headers: HEADERS,
    });
  }

  if (!env.STRIPE_SECRET_KEY) {
    return new Response(
      paginaErro('Checkout indisponível', 'O pagamento em USD/EUR ainda não está habilitado neste ambiente.'),
      { status: 503, headers: HEADERS },
    );
  }

  const resultado = await iniciarCheckoutStripe(env, {
    pieceId,
    currency,
    origin: url.origin,
    lang: normalizeLang(url.searchParams.get('lang')),
  });

  if (!resultado.ok) {
    const mensagem =
      resultado.pieceStatus === 'sold'
        ? 'Esta peça já foi vendida e saiu do acervo.'
        : resultado.pieceStatus === 'hidden'
          ? 'Esta peça não está disponível para compra.'
          : resultado.code === 'unavailable'
            ? 'Esta peça acabou de ser reservada por outro comprador. Escolha outra na coleção.'
            : resultado.error;
    return new Response(paginaErro('Não foi possível iniciar o pagamento', mensagem), {
      status: resultado.status,
      headers: HEADERS,
    });
  }

  // 302: o navegador segue para a Stripe com a URL intacta (fragmento incluido).
  return new Response(null, {
    status: 302,
    headers: { ...HEADERS, location: resultado.url },
  });
};
