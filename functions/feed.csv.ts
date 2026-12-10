/**
 * GET /feed.csv — Onda 2.9 (2026-12-10).
 *
 * O mesmo catalogo do feed RSS, em CSV (formato de importacao em massa do
 * Merchant Center). Serve para quando o Merchant pedir planilha em vez de RSS.
 */

import type { Env } from './_lib/env';
import { normalizeLang } from './_lib/lang';
import { feedCsv, montarItens } from './_lib/feed';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const lang = normalizeLang(url.searchParams.get('lang'));
  const moedaBruta = (url.searchParams.get('moeda') ?? 'brl').trim().toLowerCase();
  const moeda = moedaBruta === 'usd' || moedaBruta === 'eur' ? moedaBruta : 'brl';

  const itens = await montarItens(env, url.origin, lang, moeda);

  return new Response(feedCsv(itens), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'cache-control': 'public, max-age=1800',
      'x-robots-tag': 'noindex, follow',
    },
  });
};
