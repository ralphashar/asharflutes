/**
 * POST /admin/logout — Onda 1' (2026-12-09).
 *
 * Encerra a sessao do painel. Nao exige sessao valida: apagar o cookie de quem
 * nao esta autenticado nao tem efeito colateral.
 */

import { adminLogoutCookieHeader } from '../_lib/admin-auth';

export const onRequestPost: PagesFunction = async () =>
  new Response(null, {
    status: 303,
    headers: {
      location: '/admin',
      'set-cookie': adminLogoutCookieHeader(),
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex, nofollow',
    },
  });
