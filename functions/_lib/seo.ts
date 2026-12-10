/**
 * Controle de indexacao — Onda 2.9 (2026-12-10).
 *
 * O site so deve ser indexado quando houver peca no acervo. Enquanto o
 * catalogo estiver vazio, **todas** as respostas levam `x-robots-tag: noindex,
 * nofollow` e o `robots.txt` responde `Disallow: /`.
 *
 * A verificacao roda no `_middleware` (que passa na frente de tudo, ate dos
 * arquivos estaticos) e usa o cache do Workers por 60 segundos — o D1 e
 * consultado uma vez por minuto, nao a cada requisicao.
 *
 * Quando a primeira peca e cadastrada no painel, o site passa a ser indexavel
 * sozinho: nao ha flag para virar.
 */

interface EnvComBanco {
  DB: D1Database;
}

const CHAVE_CACHE = 'https://seo-interno/catalogo-vazio';
const SEGUNDOS_CACHE = 60;

/**
 * O catalogo esta vazio (nenhuma peca visivel)?
 *
 * Pecas com `status = 'hidden'` nao contam: elas nao aparecem na vitrine.
 */
export async function catalogoVazio(env: EnvComBanco): Promise<boolean> {
  let vazio: boolean | null = null;

  try {
    const guardado = await caches.default.match(new Request(CHAVE_CACHE));
    if (guardado) {
      const dados = (await guardado.json()) as { vazio?: boolean };
      if (typeof dados.vazio === 'boolean') vazio = dados.vazio;
    }
  } catch {
    // Sem cache (ou cache indisponivel): seguimos para o D1.
  }

  if (vazio === null) {
    try {
      const linha = await env.DB
        .prepare("SELECT COUNT(*) AS total FROM pieces WHERE status != 'hidden'")
        .first<{ total: number }>();
      vazio = (linha?.total ?? 0) === 0;
    } catch {
      // D1 fora do ar: nao bloqueia o site — sem indexacao por precaution.
      return true;
    }

    try {
      await caches.default.put(
        new Request(CHAVE_CACHE),
        new Response(JSON.stringify({ vazio }), {
          headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${SEGUNDOS_CACHE}` },
        }),
      );
    } catch {
      // Cache indisponivel: sem problema, so consulta mais vezes.
    }
  }

  return vazio;
}

/** `robots.txt` conforme o estado do catalogo. */
export function robotsTxt(vazio: boolean, origem: string): string {
  if (vazio) {
    return ['User-agent: *', 'Disallow: /', ''].join('\n');
  }
  return ['User-agent: *', 'Allow: /', '', `Sitemap: ${origem}/sitemap.xml`, ''].join('\n');
}

/** `sitemap.xml` — o site e uma pagina unica por enquanto. */
export function sitemapXml(vazio: boolean, origem: string, agora: string): string {
  const urls = vazio
    ? ''
    : `  <url>\n    <loc>${origem}/</loc>\n    <lastmod>${agora}</lastmod>\n    <changefreq>weekly</changefreq>\n  </url>\n`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}</urlset>\n`;
}
