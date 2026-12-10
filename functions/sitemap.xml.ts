/**
 * GET /sitemap.xml — Onda 2.9 (2026-12-10).
 *
 * O site e, por enquanto, uma pagina unica: a vitrine traz todas as pecas em
 * cards (a ancora `#collection`). O sitemap lista a raiz enquanto houver peca
 * no acervo; com o catalogo vazio, ele sai vazio — o site nem entra na fila
 * de indexacao.
 *
 * Quando cada peca ganhar uma URL propria (`/peca/<id>`), e aqui que ela passa
 * a ser listada — uma por linha, com a data da ultima mudanca.
 */

import type { Env } from './_lib/env';
import { catalogoVazio, sitemapXml } from './_lib/seo';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const origem = new URL(request.url).origin;

  const portaoLigado = (env.ACCESS_GATE ?? 'on').toLowerCase() !== 'off';

  let vazio = true;
  if (!portaoLigado) {
    try {
      vazio = await catalogoVazio(env);
    } catch {
      vazio = true;
    }
  }

  return new Response(sitemapXml(vazio, origem, new Date().toISOString().slice(0, 10)), {
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'cache-control': 'public, max-age=300',
      'x-robots-tag': vazio ? 'noindex, nofollow' : 'index, follow',
    },
  });
};
