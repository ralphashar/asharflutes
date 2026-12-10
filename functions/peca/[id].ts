/**
 * GET /peca/<id> — Onda 2.9 (2026-12-10).
 *
 * Atalho de compatibilidade: a URL canonica de uma peca e' /<idioma>/peca/<id>
 * (o idioma na frente do slug, como /pt e /fr na vitrine). Este caminho sem
 * idioma leva para a versao em ingles, com redirecionamento permanente.
 */

import type { Env } from '../_lib/env';

export const onRequestGet: PagesFunction<Env> = async ({ params }) => {
  const id = String(params.id ?? '').trim();
  const destino = `/en/peca/${encodeURIComponent(id)}`;

  return new Response(null, {
    status: 301,
    headers: {
      location: destino,
      'cache-control': 'public, max-age=3600',
    },
  });
};
