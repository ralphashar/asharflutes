/**
 * Idioma e moeda por pais — Onda 2.10 (2026-12-11).
 *
 * Por que existe: a vitrine sempre nascia em ingles e com preco em dolar, mesmo
 * para quem chegava do Brasil. O pais de origem vem da Cloudflare
 * (`request.cf.country`; no `pages dev`, o header `cf-ipcountry`) e define a
 * primeira impressao do site.
 *
 * Duas regras que nao mudam:
 *
 * 1. **Fallback e' ingles + USD.** Pais fora do mapa, desconhecido ou ausente
 *    cai em `en`/`USD` — o site nunca "adivinha" uma moeda que nao sabe cobrar.
 * 2. **A moeda segue o pais, nao o idioma.** Um portugues ve a pagina em
 *    portugues e paga em euro; o BRL e' a moeda da compra nacional brasileira e
 *    nao se aplica a quem esta fora do Brasil.
 *
 * O pais prevalece apenas na primeira visita: uma escolha manual do comprador
 * fica gravada em cookie (`ashar_pref`) e vence esta deteccao.
 */

export type Moeda = 'BRL' | 'USD' | 'EUR';
export type Idioma = 'pt' | 'en' | 'fr' | 'es' | 'it';

export interface PreferenciaOrigem {
  /** ISO-3166 alfa-2, ou null quando a Cloudflare nao informa. */
  country: string | null;
  lang: Idioma;
  currency: Moeda;
}

/** Paises da zona do euro (inclui os que usam o euro sem ser da UE). */
const ZONA_EURO = new Set([
  'AD', 'AT', 'BE', 'CY', 'DE', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'IE', 'IT',
  'LT', 'LU', 'LV', 'MC', 'ME', 'MT', 'NL', 'PT', 'SI', 'SK', 'SM', 'VA', 'XK',
]);

const PORTUGUES = new Set(['BR', 'PT', 'AO', 'MZ', 'CV', 'GW', 'ST', 'TL']);

const ESPANHOL = new Set([
  'ES', 'MX', 'AR', 'CO', 'CL', 'PE', 'VE', 'EC', 'BO', 'PY', 'UY', 'GT', 'CR',
  'PA', 'DO', 'HN', 'SV', 'NI', 'CU', 'PR', 'GQ',
]);

const FRANCES = new Set([
  'FR', 'BE', 'CH', 'LU', 'MC', 'SN', 'CI', 'CM', 'BF', 'ML', 'NE', 'TG', 'BJ',
  'GA', 'CG', 'CD', 'MG', 'HT', 'DJ', 'KM',
]);

const ITALIANO = new Set(['IT', 'SM', 'VA']);

/** Normaliza o codigo do pais; `XX` (desconhecido) e `T1` (Tor) viram null. */
export function normalizarPais(valor: string | null | undefined): string | null {
  if (!valor) return null;
  const pais = valor.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(pais)) return null;
  if (pais === 'XX' || pais === 'T1') return null;
  return pais;
}

/** Codigo do pais da requisicao: `request.cf` em producao, header no dev. */
export function paisDaRequisicao(request: Request): string | null {
  // O header vem primeiro porque a Cloudflare o define na borda (o cliente nao
  // consegue forjar) e ele tambem existe no `pages dev`, o que permite testar
  // pais por pais. `request.cf` fica como reserva.
  const doHeader = normalizarPais(request.headers.get('cf-ipcountry'));
  if (doHeader) return doHeader;
  const cf = (request as Request & { cf?: { country?: string } }).cf;
  return normalizarPais(cf?.country);
}

export function idiomaPorPais(pais: string | null): Idioma {
  if (!pais) return 'en';
  if (PORTUGUES.has(pais)) return 'pt';
  if (ESPANHOL.has(pais)) return 'es';
  if (FRANCES.has(pais)) return 'fr';
  if (ITALIANO.has(pais)) return 'it';
  return 'en';
}

export function moedaPorPais(pais: string | null): Moeda {
  if (!pais) return 'USD';
  if (pais === 'BR') return 'BRL';
  if (ZONA_EURO.has(pais)) return 'EUR';
  return 'USD';
}

/** Idioma e moeda da primeira visita de um pais. */
export function preferenciaPorPais(pais: string | null | undefined): PreferenciaOrigem {
  const country = normalizarPais(pais);
  return { country, lang: idiomaPorPais(country), currency: moedaPorPais(country) };
}
