/**
 * Pagina da peca — Onda 2.9 (2026-12-10).
 *
 * A vitrine e uma pagina unica, com as pecas em cards. Isso significa que
 * cada peca nao tinha URL propria: nao era indexavel, nao dava para compartilhar
 * um link direto e o preco/preço de cada peça nao aparecia na busca.
 *
 * Esta pagina resolve: `/peca/<id>` (e `/peca/<id>/<idioma>`) sao paginas de
 * verdade, renderizadas no servidor, com os metadados que o buscador e o
 * WhatsApp leem.
 *
 * O preco e o do D1 (BRL, a fonte unica); as versoes em USD/EUR sao as que o
 * catalogo ja calcula com o cambio do dia e o spread do painel.
 */

import type { Env } from './env';
import { getPiece, getSetting } from './db';
import { computePrices, getDailyRates } from './pricing';
import { CONFIRMACAO, normalizeLang, type Lang } from './lang';
import { SITE_BASE_CSS, SITE_HEADER_HTML, SITE_HEAD } from './site-style';

export interface PecaView {
  id: string;
  titulo: string;
  descricao: string;
  tipo: string;
  comprimento: string | null;
  afinacao: string | null;
  precoBrl: number;
  precoUsd: number | null;
  precoEur: number | null;
  videoKey: string | null;
  /** Imagem de capa (um frame do video): vira o og:image e a espera do video. */
  posterKey: string | null;
  lang: Lang;
  /** Idiomas em que a peca tem traducao de verdade (o hreflang segue esta lista). */
  idiomas: string[];
  origem: string;
  urlCanonica: string;
}

const CSS_PECA = `
  body { min-height: 100vh; display: flex; flex-direction: column; }
  main { width: min(58rem, 100%); margin: 0 auto; padding: 0 1rem 4rem; }
  .grade { display: grid; gap: 2rem; grid-template-columns: 1fr; }
  @media (min-width: 56rem) { .grade { grid-template-columns: 1.25fr .85fr; align-items: start; } }
  .midia { border: 1px solid var(--site-borda); border-radius: 16px; overflow: hidden; background: #0a1a11; }
  .midia video { display: block; width: 100%; height: auto; background: #000; }
  .sem-video { padding: 3rem 1.5rem; text-align: center; color: var(--site-salvia); font-size: .85rem; }
  .painel { border: 1px solid var(--site-borda); border-radius: 16px; background: var(--site-card); padding: 1.6rem; }
  .rotulo { font-size: .72rem; letter-spacing: .24em; text-transform: uppercase; color: var(--site-ouro); }
  h2.titulo { font-size: 1.9rem; margin: .5rem 0 .3rem; }
  .ficha { display: grid; grid-template-columns: 8rem 1fr; gap: .4rem 1rem; margin: 1.2rem 0; font-size: .9rem; }
  .ficha dt { color: var(--site-salvia); }
  .ficha dd { margin: 0; color: var(--site-claro); }
  .preco { font-family: Cinzel, Georgia, serif; font-size: 1.7rem; color: var(--site-ouro); margin: .4rem 0 .2rem; }
  .precos { font-size: .8rem; color: var(--site-salvia); }
  .moedas { display: inline-flex; gap: .35rem; margin: .9rem 0 0; }
  .moedas button { background: transparent; border: 1px solid var(--site-borda); color: var(--site-salvia);
                   border-radius: 999px; padding: .22rem .75rem; font: inherit; font-size: .72rem; cursor: pointer;
                   letter-spacing: .06em; }
  .moedas button:hover { border-color: var(--site-ouro); color: var(--site-ouro); }
  .moedas button.ativo { border-color: var(--site-ouro); color: var(--site-ouro); }
  .descricao { color: var(--site-salvia); font-size: .95rem; line-height: 1.7; white-space: pre-line; }
  .comprar { display: inline-block; margin-top: 1.2rem; padding: .85rem 1.4rem; border-radius: 10px;
             background: var(--site-ouro); color: #0b1b11; text-decoration: none; font-weight: 600;
             font-size: .82rem; letter-spacing: .08em; text-transform: uppercase; }
  .comprar:hover { background: var(--site-ouro-claro); }
  .voltar { display: inline-block; margin-top: 1.2rem; color: var(--site-ouro); font-size: .85rem; text-decoration: none; }
  .idiomas { margin-top: 2rem; padding-top: 1.2rem; border-top: 1px solid var(--site-borda);
            display: flex; gap: .8rem; flex-wrap: wrap; font-size: .78rem; letter-spacing: .12em; text-transform: uppercase; }
  .idiomas a { color: var(--site-salvia); text-decoration: none; }
  .idiomas a:hover, .idiomas a[aria-current="page"] { color: var(--site-ouro); }
`;

/** Preco formatado na moeda da vitrine (a base e o BRL). */
function reais(centavos: number): string {
  return `R$ ${(centavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function dolares(centavos: number | null): string | null {
  if (centavos === null) return null;
  return `US$ ${(centavos / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function euros(centavos: number | null): string | null {
  if (centavos === null) return null;
  return `€ ${(centavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Descricao curta para os metadados (o Google corta em ~160 caracteres). */
function descricaoCurta(texto: string): string {
  const limpo = texto.replace(/\s+/g, ' ').trim();
  return limpo.length > 160 ? `${limpo.slice(0, 157)}…` : limpo;
}

function escapar(valor: string): string {
  return valor
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Monta a view da peca, com o preco nas tres moedas. */
export async function montarPeca(
  env: Env,
  id: string,
  lang: Lang,
  origem: string,
): Promise<PecaView | null> {
  const peca = await getPiece(env.DB, id);
  if (!peca) return null;
  if (peca.status === 'hidden') return null;

  const agora = Date.now();
  let usd: number | null = null;
  let eur: number | null = null;
  try {
    const [fx, spread] = await Promise.all([getDailyRates(env.DB, env, agora), getSpread(env)]);
    const precos = computePrices(peca.price_brl, fx, spread);
    usd = precos.usd ?? null;
    eur = precos.eur ?? null;
  } catch {
    // Sem cambio do dia: a pagina mostra so o preco em BRL (que e a base).
  }

  // Traducoes de verdade (o painel deixa os campos de idioma opcionais).
  const campos = peca as unknown as Record<string, string | null>;
  const traduzidos: Record<string, { titulo: string; descricao: string }> = {};
  for (const codigo of ['en', 'pt', 'fr', 'es', 'it']) {
    const titulo = codigo === 'pt' ? peca.title_pt : campos[`title_${codigo}`];
    if (titulo && titulo.trim()) {
      traduzidos[codigo] = {
        titulo: titulo.trim(),
        descricao: (codigo === 'pt' ? peca.desc_pt : campos[`desc_${codigo}`]) || '',
      };
    }
  }
  if (!traduzidos.pt && peca.title_pt) {
    traduzidos.pt = { titulo: peca.title_pt, descricao: peca.desc_pt || '' };
  }

  // O idioma pedido vale se houver traducao; senao, cai no que existir.
  const idiomas = Object.keys(traduzidos);
  const usado: Lang = traduzidos[lang]
    ? lang
    : traduzidos.en
      ? 'en'
      : ((idiomas[0] as Lang | undefined) ?? 'pt');

  const titulo = traduzidos[usado]?.titulo ?? `Opus #${peca.id}`;
  const descricao = traduzidos[usado]?.descricao ?? '';

  // O idioma vem antes do slug da pagina: /fr/peca/042 (e nao /peca/042/fr).
  const caminho = (codigo: string) => `/${codigo}/peca/${peca.id}`;

  return {
    id: peca.id,
    titulo,
    descricao,
    tipo: peca.type_label,
    comprimento: peca.length,
    afinacao: peca.tuning,
    precoBrl: peca.price_brl,
    precoUsd: usd,
    precoEur: eur,
    videoKey: peca.video_key,
    posterKey: peca.poster_key,
    lang: usado,
    idiomas: idiomas.sort(),
    origem,
    urlCanonica: `${origem}${caminho(usado)}`,
  };
}

/** A pagina pronta (HTML com os metadados). */
export function paginaPeca(v: PecaView): string {
  const texto = CONFIRMACAO[v.lang];
  const tituloPagina = `${v.titulo} — Opus #${v.id} | Ashar Flutes`;
  const descricao = descricaoCurta(v.descricao);
  // A imagem de capa e' um frame do proprio video (extraido no painel). Sem
  // capa, cai na imagem do site.
  const imagem = v.posterKey ? `${v.origem}/api/media/${v.posterKey}` : `${v.origem}/hero-bg.jpg`;

  // O hreflang so aponta para idiomas em que a peca tem traducao: mandar o
  // Google para uma pagina em outra lingua com o mesmo conteudo e o que faz o
  // sinal ser descartado.
  const hreflang = v.idiomas
    .map((code) => {
      const url = `${v.origem}/${code}/peca/${v.id}`;
      return `  <link rel="alternate" hreflang="${code}" href="${url}">`;
    })
    .join('\n');

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: v.titulo,
    description: descricao,
    image: [imagem],
    sku: `ASHAR-${v.id}`,
    material: 'Bamboo',
    category: v.tipo,
    brand: { '@type': 'Brand', name: 'Ashar Flutes' },
    offers: {
      '@type': 'Offer',
      // A oferta usa a moeda da pagina: e o preco que aparece nela.
      priceCurrency: v.lang === 'pt' ? 'BRL' : 'USD',
      price:
        v.lang === 'pt'
          ? (v.precoBrl / 100).toFixed(2)
          : ((v.precoUsd ?? v.precoBrl) / 100).toFixed(2),
      availability: 'https://schema.org/InStock',
      itemCondition: 'https://schema.org/NewCondition',
      url: v.urlCanonica,
      seller: { '@type': 'Organization', name: 'Ashar Flutes' },
    },
  };

  // O preco principal segue a regra da vitrine: em portugues, a moeda e o real
  // (compra no Brasil, sem spread); nos demais idiomas, o dolar da vitrine
  // (que tem o spread do cambio). As outras moedas ficam logo abaixo — o que
  // aparece na pagina e o que sera cobrado sao sempre o mesmo numero.
  const emReais = v.lang === 'pt';
  const precoPrincipal = emReais ? reais(v.precoBrl) : (dolares(v.precoUsd) ?? reais(v.precoBrl));
  const outras = (emReais
    ? [dolares(v.precoUsd), euros(v.precoEur)]
    : [reais(v.precoBrl), euros(v.precoEur)]
  )
    .filter(Boolean)
    .join(' · ');

  // O botao compra na moeda escolhida. O padrao segue o idioma da pagina.
  const linkCompra = emReais
    ? `/checkout/brl?peca=${encodeURIComponent(v.id)}&lang=pt`
    : `/comprar?peca=${encodeURIComponent(v.id)}&lang=${v.lang}`;

  // O seletor de idiomas mostra **os cinco**: e navegacao. O hreflang, esse sim,
  // so lista os idiomas com traducao de verdade (sinal de SEO).
  const linksIdioma = ['en', 'pt', 'fr', 'es', 'it']
    .map((code) => {
      const url = `/${code}/peca/${v.id}`;
      const atual = code === v.lang ? ' aria-current="page"' : '';
      return `      <a href="${url}"${atual}>${code}</a>`;
    })
    .join('\n');

  // Dados para o seletor de moeda (funciona sem JavaScript no preco inicial).
  const moedas = [
    ...(emReais ? ['brl'] : []),
    'usd',
    'eur',
  ];
  const precosPorMoeda: Record<string, string> = {
    brl: reais(v.precoBrl),
    usd: dolares(v.precoUsd) ?? '—',
    eur: euros(v.precoEur) ?? '—',
  };
  const linksPorMoeda: Record<string, string> = {
    brl: `/checkout/brl?peca=${encodeURIComponent(v.id)}&lang=pt`,
    usd: `/comprar?peca=${encodeURIComponent(v.id)}&lang=${v.lang}&moeda=usd`,
    eur: `/comprar?peca=${encodeURIComponent(v.id)}&lang=${v.lang}&moeda=eur`,
  };
  const dados = {
    moedas,
    padrao: emReais ? 'brl' : 'usd',
    precos: precosPorMoeda,
    links: linksPorMoeda,
    brl: emReais,
  };

  return `<!DOCTYPE html>
<html lang="${v.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapar(tituloPagina)}</title>
<meta name="description" content="${escapar(descricao)}">
<link rel="canonical" href="${v.urlCanonica}">
${hreflang}
  <link rel="alternate" hreflang="x-default" href="${v.origem}/en/peca/${v.id}">
<meta property="og:type" content="product">
<meta property="og:site_name" content="Ashar Flutes">
<meta property="og:title" content="${escapar(tituloPagina)}">
<meta property="og:description" content="${escapar(descricao)}">
<meta property="og:url" content="${v.urlCanonica}">
<meta property="og:image" content="${imagem}">
<meta property="og:locale" content="${v.lang === 'pt' ? 'pt_BR' : v.lang.toUpperCase()}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapar(tituloPagina)}">
<meta name="twitter:description" content="${escapar(descricao)}">
<meta name="twitter:image" content="${imagem}">
<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
${SITE_HEAD}
<style>${SITE_BASE_CSS}
${CSS_PECA}
</style>
</head>
<body>
${SITE_HEADER_HTML}
<main>
  <div class="grade">
    <div class="midia">
      ${
        v.videoKey
          ? `<video controls playsinline preload="metadata" poster="${imagem}" src="${v.origem}/api/media/${escapar(v.videoKey)}"></video>`
          : '<div class="sem-video">Demonstração em vídeo em preparação.</div>'
      }
    </div>

    <div class="painel">
      <span class="rotulo">Ashar Flutes · Opus #${escapar(v.id)}</span>
      <h2 class="titulo">${escapar(v.titulo)}</h2>

      <dl class="ficha">
        <dt>Tipo</dt><dd>${escapar(v.tipo)}</dd>
        ${v.comprimento ? `<dt>Comprimento</dt><dd>${escapar(v.comprimento)}</dd>` : ''}
        ${v.afinacao ? `<dt>Afinação</dt><dd>${escapar(v.afinacao)}</dd>` : ''}
      </dl>

      <div class="moedas" id="moedas">
        ${moedas
          .map(
            (m) =>
              `<button type="button" data-moeda="${m}" class="${m === (emReais ? 'brl' : 'usd') ? 'ativo' : ''}">${
                m === 'brl' ? 'R$' : m === 'usd' ? 'US$' : '€'
              }</button>`,
          )
          .join('\n        ')}
      </div>
      <div class="preco" id="preco">${precoPrincipal}</div>
      ${outras ? `<div class="precos" id="precos">${escapar(outras)}</div>` : ''}

      <p class="descricao">${escapar(v.descricao)}</p>

      <a class="comprar" id="comprar" href="${linkCompra}">Comprar esta peça</a>
      <br>
      <a class="voltar" href="/${v.lang}">← Voltar à coleção</a>

      <div class="idiomas">
${linksIdioma}
      </div>
    </div>
  </div>
</main>
<script id="dados-moedas" type="application/json">${JSON.stringify(dados)}</script>
<script>
(function () {
  var el = document.getElementById('dados-moedas');
  if (!el) return;
  var dados;
  try { dados = JSON.parse(el.textContent); } catch (e) { return; }

  var preco = document.getElementById('preco');
  var outras = document.getElementById('precos');
  var comprar = document.getElementById('comprar');
  var botoes = Array.prototype.slice.call(document.querySelectorAll('#moedas button'));

  function aplicar(moeda) {
    if (!dados.precos[moeda]) return;
    if (preco) preco.textContent = dados.precos[moeda];
    if (outras) {
      var resto = dados.moedas
        .filter(function (m) { return m !== moeda; })
        .map(function (m) { return dados.precos[m]; })
        .filter(Boolean);
      outras.textContent = resto.join(' · ');
    }
    if (comprar) comprar.setAttribute('href', dados.links[moeda]);
    botoes.forEach(function (b) {
      if (b.getAttribute('data-moeda') === moeda) b.classList.add('ativo');
      else b.classList.remove('ativo');
    });
  }

  botoes.forEach(function (b) {
    b.addEventListener('click', function () { aplicar(b.getAttribute('data-moeda')); });
  });
})();
</script>
</body>
</html>`;
}

/** O `getSpread` vive no modulo de precos; reexportado aqui para uso local. */
async function getSpread(env: Env): Promise<number> {
  const bruto = await getSetting(env.DB, 'fx_spread', '0.05');
  const valor = Number(bruto);
  return Number.isFinite(valor) ? valor : 0.05;
}
