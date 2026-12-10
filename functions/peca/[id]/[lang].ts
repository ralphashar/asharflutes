/**
 * GET /peca/<id>/<idioma> — Onda 2.9 (2026-12-10).
 *
 * Atalho de compatibilidade: a URL canonica da peca e' /<idioma>/peca/<id> (o
 * idioma na frente do slug, como na vitrine). Este caminho antigo — idioma
 * depois — redireciona permanentemente para a forma nova.
 */

import type { Env } from '../../_lib/env';

export const onRequestGet: PagesFunction<Env> = async ({ params }) => {
  const id = String(params.id ?? '').trim();
  const idioma = String(params.lang ?? '').trim().toLowerCase();
  const destino = `/${encodeURIComponent(idioma)}/peca/${encodeURIComponent(id)}`;

  return new Response(null, {
    status: 301,
    headers: {
      location: destino,
      'cache-control': 'public, max-age=3600',
    },
  });
};
