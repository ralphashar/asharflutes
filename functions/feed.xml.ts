/**
 * GET /feed.xml — Onda 2.9 (2026-12-10).
 *
 * Feed de produtos para o Google Shopping (RSS 2.0 com o namespace `g:`).
 *
 * Este e o endereco que se cadastra no Merchant Center. Ele nao e uma pagina
 * da vitrine: nao entra no sitemap e leva `noindex` — o Google o busca, mas
 * nao o indexa como pagina.
 *
 * Parametros:
 *   lang  — idioma do texto (pt, en, fr, es, it). Padrao: en.
 *   moeda — BRL (padrao), USD ou EUR.
 */

import type { Env } from './_lib/env';
import { normalizeLang } from './_lib/lang';
import { feedRss, montarItens, textosDoFeed } from './_lib/feed';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const lang = normalizeLang(url.searchParams.get('lang'));
  const moedaBruta = (url.searchParams.get('moeda') ?? 'brl').trim().toLowerCase();
  const moeda = moedaBruta === 'usd' || moedaBruta === 'eur' ? moedaBruta : 'brl';

  const origem = url.origin;
  const itens = await montarItens(env, origem, lang, moeda);
  const textos = textosDoFeed(lang);

  return new Response(feedRss(itens, origem, lang, textos.titulo, textos.descricao), {
    headers: {
      'content-type': 'application/rss+xml; charset=utf-8',
      'cache-control': 'public, max-age=1800',
      'x-robots-tag': 'noindex, follow',
    },
  });
};
