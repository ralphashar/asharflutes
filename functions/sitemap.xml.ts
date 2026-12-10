/**
 * GET /sitemap.xml — Onda 2.9 (2026-12-10).
 *
 * Lista o que existe de indexavel:
 *   - a vitrine, nas 5 linguas;
 *   - a pagina de cada peca visivel, nas 5 linguas.
 *
 * Com o catalogo vazio, o sitemap sai vazio — o site nem entra na fila de
 * indexacao (ver `functions/_lib/seo.ts`).
 */

import type { Env } from './_lib/env';
import { listPublicPieces } from './_lib/db';
import { catalogoVazio } from './_lib/seo';

const IDIOMAS = ['en', 'pt', 'fr', 'es', 'it'];

function urlDe(origem: string, caminho: string, hoje: string, frequencia: string): string {
  return `  <url>\n    <loc>${origem}${caminho}</loc>\n    <lastmod>${hoje}</lastmod>\n    <changefreq>${frequencia}</changefreq>\n  </url>\n`;
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const origem = new URL(request.url).origin;

  const portaoLigado = (env.ACCESS_GATE ?? 'on').toLowerCase() !== 'off';

  let vazio = true;
  let pecas: Awaited<ReturnType<typeof listPublicPieces>> = [];
  if (!portaoLigado) {
    try {
      vazio = await catalogoVazio(env);
      if (!vazio) pecas = await listPublicPieces(env.DB);
    } catch {
      vazio = true;
    }
  }

  const hoje = new Date().toISOString().slice(0, 10);
  let urls = '';

  if (!vazio) {
    for (const idioma of IDIOMAS) {
      urls += urlDe(origem, `/${idioma}`, hoje, 'weekly');
    }
    for (const peca of pecas) {
      // So entram no sitemap os idiomas em que a peca tem traducao: uma pagina
      // de idioma sem traducao repete o conteudo de outro idioma (o canonical
      // dela aponta para a traducao) e nao deve ser anunciada.
      const campos = peca as unknown as Record<string, string | null>;
      const idiomas = IDIOMAS.filter((codigo) =>
        codigo === 'pt'
          ? Boolean(peca.title_pt && peca.title_pt.trim())
          : Boolean(campos[`title_${codigo}`] && campos[`title_${codigo}`]!.trim()),
      );
      if (!idiomas.includes('en')) idiomas.unshift('en');

      for (const idioma of idiomas) {
        const caminho = `/${idioma}/peca/${peca.id}`;
        const atualizado = new Date(peca.updated_at || peca.created_at).toISOString().slice(0, 10);
        urls += urlDe(origem, caminho, atualizado, 'monthly');
      }
    }
  }

  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}</urlset>\n`,
    {
      headers: {
        'content-type': 'application/xml; charset=utf-8',
        'cache-control': 'public, max-age=300',
        'x-robots-tag': vazio ? 'noindex, nofollow' : 'index, follow',
      },
    },
  );
};
