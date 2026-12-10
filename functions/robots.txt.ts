/**
 * GET /robots.txt — Onda 2.9 (2026-12-10).
 *
 * Enquanto o catalogo estiver vazio, o site **nao deve ser indexado**:
 * `Disallow: /`. Quando houver peca cadastrada, libera e aponta o sitemap.
 */

import type { Env } from './_lib/env';
import { catalogoVazio, robotsTxt } from './_lib/seo';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const origem = new URL(request.url).origin;

  // Com o portao de homologacao ligado, o site nao existe para o indice:
  // o robots.txt precisa dizer a mesma coisa que os cabecalhos dizem.
  const portaoLigado = (env.ACCESS_GATE ?? 'on').toLowerCase() !== 'off';

  let vazio = true;
  if (!portaoLigado) {
    try {
      vazio = await catalogoVazio(env);
    } catch {
      // Sem D1 ou com erro: mantem bloqueado (o indice nao e mais seguro que o site).
      vazio = true;
    }
  }

  return new Response(robotsTxt(vazio, origem), {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'public, max-age=300',
      'x-robots-tag': vazio ? 'noindex, nofollow' : 'index, follow',
    },
  });
};
