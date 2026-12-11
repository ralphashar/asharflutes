/**
 * GET /api/geo — Onda 2.10 (2026-12-11).
 *
 * Devolve o idioma e a moeda sugeridos pelo pais de origem da requisicao:
 *
 *   { country: 'BR', lang: 'pt', currency: 'BRL' }
 *   { country: null, lang: 'en', currency: 'USD' }   // fallback
 *
 * O navegador consulta esta rota uma vez, na inicializacao, e so quando o
 * comprador ainda nao escolheu idioma/moeda na mao (cookie `ashar_pref`).
 * Nao ha cache: a resposta depende do IP de quem chamou (`no-store` e `vary`),
 * e uma CDN guardando isso serviria o pais errado para o visitante seguinte.
 *
 * Sem pais conhecido o site nasce em ingles com preco em dolar — o fallback
 * decidido com o Ralph. O BRL nunca aparece como sugestao fora do Brasil.
 */

import { json } from '../_lib/env';
import { paisDaRequisicao, preferenciaPorPais } from '../_lib/geo';

export const onRequestGet: PagesFunction = async ({ request }) => {
  const pais = paisDaRequisicao(request);
  return json(preferenciaPorPais(pais), 200, { vary: 'CF-IPCountry' });
};
