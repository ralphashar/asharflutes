/**
 * Feed de produtos para o Google Shopping — Onda 2.9 (2026-12-10).
 *
 * O Merchant Center aceita o feed de um site em **RSS 2.0** (com o namespace
 * `g:`) ou em CSV. Os dois sao gerados aqui, a partir do **mesmo** catalogo
 * do D1 — o que o painel cadastra e o que o Shopping recebe.
 *
 * Decisoes:
 *
 *   - Entram **so as pecas disponiveis** (`status = 'available'`). Uma peca
 *     vendida e unica: anuncia-la no Shopping levaria gente a uma pagina que
 *     nao compra. As demais continuam visiveis no acervo do site.
 *   - O preco e o **mesmo do painel**, em BRL (a moeda-base, sem spread). O
 *     preco da vitrine ja e "preco com tudo incluso" (frete expresso na
 *     politica de envio), que e o que o Google espera.
 *   - A imagem e a **foto** da peca (`photo_key`); sem ela, cai na **capa**
 *     (o frame do video). O video entra tambem, com o link e o tipo — o
 *     Merchant aceita e mostra video no anuncio.
 *   - O texto segue o idioma do feed (`?lang=`), padrao ingles, com o titulo e
 *     a descricao naquela lingua (o painel traduz as pecas).
 */

import type { Env } from './env';
import { listPublicPieces, type PieceRow } from './db';
import { CONFIRMACAO, normalizeLang, type Lang } from './lang';
import { computePrices, getDailyRates, getSpread } from './pricing';

export interface ItemFeed {
  sku: string;
  titulo: string;
  descricao: string;
  link: string;
  imagem: string | null;
  video: string | null;
  videoTipo: string | null;
  preco: string;
  moeda: string;
  marca: string;
  tipo: string;
  material: string;
}

const TIPOS_VIDEO: Record<string, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
};

function textoDaPeca(peca: PieceRow, lang: Lang): { titulo: string; descricao: string } {
  const campos = peca as unknown as Record<string, string | null>;
  const titulo =
    (lang === 'pt' ? peca.title_pt : campos[`title_${lang}`]) || peca.title_pt || `Opus #${peca.id}`;
  const descricao =
    (lang === 'pt' ? peca.desc_pt : campos[`desc_${lang}`]) || peca.desc_pt || '';
  return { titulo, descricao };
}

function escaparXml(valor: string): string {
  return valor
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Monta os itens do feed a partir das pecas disponiveis.
 *
 * `moeda`: `brl` (padrao), `usd` ou `eur`. O preco do BRL e o base do painel;
 * as outras moedas sao as que a vitrine calcula com o cambio do dia e o spread.
 */
export async function montarItens(
  env: Env,
  origem: string,
  lang: Lang,
  moeda: 'brl' | 'usd' | 'eur',
): Promise<ItemFeed[]> {
  const pecas = (await listPublicPieces(env.DB)).filter((p) => p.status === 'available');
  const itens: ItemFeed[] = [];

  // Cambio do dia e spread do painel — o mesmo calculo da vitrine.
  let fx: Awaited<ReturnType<typeof getDailyRates>> = null;
  let spread = 0.05;
  try {
    [fx, spread] = await Promise.all([getDailyRates(env.DB, env, Date.now()), getSpread(env.DB, env)]);
  } catch {
    // Sem cambio do dia: o feed sai so em BRL.
  }

  for (const peca of pecas) {
    const { titulo, descricao } = textoDaPeca(peca, lang);
    const imagemChave = peca.photo_key || peca.poster_key;
    const videoExt = peca.video_key ? peca.video_key.slice(peca.video_key.lastIndexOf('.') + 1) : '';

    // O preco na moeda escolhida (o BRL e a base; USD/EUR vem do cambio do dia).
    const calculados = computePrices(peca.price_brl, fx, spread);
    let precoCentavos = peca.price_brl;
    if (moeda === 'usd') precoCentavos = calculados.usd ?? peca.price_brl;
    if (moeda === 'eur') precoCentavos = calculados.eur ?? peca.price_brl;

    itens.push({
      sku: `ASHAR-${peca.id}`,
      titulo,
      descricao,
      link: `${origem}/${lang}/peca/${peca.id}`,
      imagem: imagemChave ? `${origem}/api/media/${imagemChave}` : `${origem}/hero-bg.jpg`,
      video: peca.video_key ? `${origem}/api/media/${peca.video_key}` : null,
      videoTipo: videoExt ? (TIPOS_VIDEO[videoExt] ?? null) : null,
      preco: (precoCentavos / 100).toFixed(2),
      moeda: moeda.toUpperCase(),
      marca: 'Ashar Flutes',
      tipo: peca.type_label,
      material: 'Bamboo',
    });
  }

  return itens;
}

/** RSS 2.0 com o namespace do Google (`g:`) e o `content:encoded`. */
export function feedRss(
  itens: ItemFeed[],
  origem: string,
  lang: Lang,
  tituloSite: string,
  descricaoSite: string,
): string {
  const linhas: string[] = [];
  linhas.push('<?xml version="1.0" encoding="UTF-8"?>');
  linhas.push(
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:media="http://search.yahoo.com/mrss/">',
  );
  linhas.push('  <channel>');
  linhas.push(`    <title>${escaparXml(tituloSite)}</title>`);
  linhas.push(`    <link>${escaparXml(origem)}/</link>`);
  linhas.push(`    <description>${escaparXml(descricaoSite)}</description>`);
  linhas.push(`    <language>${lang}</language>`);
  linhas.push(`    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>`);

  for (const item of itens) {
    linhas.push('    <item>');
    linhas.push(`      <title>${escaparXml(item.titulo)}</title>`);
    linhas.push(`      <link>${escaparXml(item.link)}</link>`);
    linhas.push(`      <description><![CDATA[${item.descricao}]]></description>`);
    linhas.push(`      <content:encoded><![CDATA[${item.descricao}]]></content:encoded>`);
    linhas.push(`      <g:id>${escaparXml(item.sku)}</g:id>`);
    linhas.push(`      <g:title>${escaparXml(item.titulo)}</g:title>`);
    linhas.push(`      <g:description><![CDATA[${item.descricao}]]></g:description>`);
    linhas.push(`      <g:link>${escaparXml(item.link)}</g:link>`);
    if (item.imagem) linhas.push(`      <g:image_link>${escaparXml(item.imagem)}</g:image_link>`);
    linhas.push('      <g:availability>in stock</g:availability>');
    linhas.push(`      <g:price>${item.preco} ${item.moeda}</g:price>`);
    linhas.push(`      <g:currency>${item.moeda}</g:currency>`);
    linhas.push('      <g:condition>new</g:condition>');
    linhas.push(`      <g:brand>${escaparXml(item.marca)}</g:brand>`);
    linhas.push(`      <g:product_type>${escaparXml(item.tipo)}</g:product_type>`);
    linhas.push(`      <g:mpn>${escaparXml(item.sku)}</g:mpn>`);
    linhas.push(`      <g:material>${escaparXml(item.material)}</g:material>`);
    if (item.video && item.videoTipo) {
      linhas.push(`      <g:video_link>${escaparXml(item.video)}</g:video_link>`);
      linhas.push(`      <g:video_type>${escaparXml(item.videoTipo)}</g:video_type>`);
      linhas.push('      <media:content url="' + escaparXml(item.video) + '" type="' + escaparXml(item.videoTipo) + '"/>');
    }
    linhas.push('    </item>');
  }

  linhas.push('  </channel>');
  linhas.push('</rss>');
  return `${linhas.join('\n')}\n`;
}

/** CSV no formato de importacao em massa do Merchant Center. */
export function feedCsv(itens: ItemFeed[]): string {
  const colunas = [
    'id',
    'title',
    'description',
    'link',
    'image_link',
    'video_link',
    'availability',
    'price',
    'currency',
    'condition',
    'brand',
    'product_type',
    'mpn',
    'material',
  ];

  const celula = (valor: string | number | null): string => {
    const texto = valor === null || valor === undefined ? '' : String(valor);
    return `"${texto.replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`;
  };

  const linhas = [colunas.join(',')];
  for (const item of itens) {
    linhas.push(
      [
        celula(item.sku),
        celula(item.titulo),
        celula(item.descricao),
        celula(item.link),
        celula(item.imagem),
        celula(item.video),
        celula('in stock'),
        celula(item.preco),
        celula(item.moeda),
        celula('new'),
        celula(item.marca),
        celula(item.tipo),
        celula(item.sku),
        celula(item.material),
      ].join(','),
    );
  }
  return `${linhas.join('\n')}\n`;
}

/** Textos do site para o cabecalho do feed, no idioma pedido. */
export function textosDoFeed(lang: Lang): { titulo: string; descricao: string } {
  const t = CONFIRMACAO[lang];
  const titulos: Record<Lang, string> = {
    pt: 'Ashar Flutes — Flautas de Bambu Únicas',
    en: 'Ashar Flutes — One-of-a-Kind Bamboo Flutes',
    fr: 'Ashar Flutes — Flûtes en Bambou Uniques',
    es: 'Ashar Flutes — Flautas de Bambú Únicas',
    it: 'Ashar Flutes — Flauti in Bambù Unici',
  };
  const descricoes: Record<Lang, string> = {
    pt: 'Flautas de bambu artesanais, feitas à mão e assinadas por Ashar. Cada peça é única, com seu próprio som. Vídeo de cada peça e envio expresso para o Brasil e o exterior.',
    en: 'Handcrafted bamboo flutes, signed by Ashar. Every piece is one of a kind, with its own voice. Video of each piece and express shipping worldwide.',
    fr: 'Flûtes en bambou façonnées à la main, signées par Ashar. Chaque pièce est unique, avec sa propre voix. Vidéo de chaque pièce et envoi express dans le monde.',
    es: 'Flautas de bambú hechas a mano, firmadas por Ashar. Cada pieza es única, con su propia voz. Vídeo de cada pieza y envío exprés a todo el mundo.',
    it: 'Flauti in bambù artigianali, firmati da Ashar. Ogni pezzo è unico, con la sua voce. Video di ogni pezzo e spedizione express in tutto il mondo.',
  };
  return { titulo: titulos[lang], descricao: descricoes[lang] };
}
