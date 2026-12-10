/**
 * GET /<idioma>/peca/<id> — Onda 2.9 (2026-12-10).
 *
 * Pagina da peca, com o idioma na frente do slug: /fr/peca/042, /pt/peca/042…
 *
 * O idioma vem antes porque e a estrutura que a vitrine usa (/pt, /fr): a
 * peca e' uma pagina do site em uma lingua, como /pt e uma pagina em
 * portugues. O canonical e o hreflang de cada peca apontam para essas URLs.
 *
 * Se a peca nao tiver traducao no idioma pedido, o conteudo cai no que
 * existir (ingles ou portugues) e o canonical aponta para a pagina do idioma
 * que realmente foi servido.
 */

import type { Env } from '../../_lib/env';
import { montarPeca, paginaPeca } from '../../_lib/piece-page';
import { normalizeLang } from '../../_lib/lang';

const IDIOMAS = ['en', 'pt', 'fr', 'es', 'it'];

export const onRequestGet: PagesFunction<Env> = async ({ params, request, env }) => {
  const id = String(params.id ?? '').trim();
  const bruto = String(params.lang ?? '').trim().toLowerCase();

  if (!/^\d{1,4}$/.test(id) || !IDIOMAS.includes(bruto)) {
    return new Response('Peca nao encontrada', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }

  const origem = new URL(request.url).origin;
  const peca = await montarPeca(env, id, normalizeLang(bruto), origem);
  if (!peca) {
    return new Response('Peca nao encontrada', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }

  return new Response(paginaPeca(peca), {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'public, max-age=300',
      'x-robots-tag': 'index, follow',
    },
  });
};
