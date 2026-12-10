/**
 * POST /admin/login — Onda 1' (2026-12-09).
 *
 * Recebe a chave do painel (`ADMIN_KEY`) por formulario e devolve o cookie de
 * sessao. A comparacao passa por HMAC, entao nao vaza tamanho nem conteudo.
 */

import type { Env } from '../_lib/env';
import { adminCookieHeader, adminKeyMatches, buildAdminCookieValue } from '../_lib/admin-auth';
import { PAGE_HEADERS, loginPage } from '../_lib/admin-page';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const secret = env.ADMIN_KEY;
  if (!secret) {
    return new Response(loginPage('Painel não configurado: falta a chave do admin.'), {
      status: 503,
      headers: PAGE_HEADERS,
    });
  }

  let key = '';
  try {
    const form = await request.formData();
    const value = form.get('key');
    key = typeof value === 'string' ? value : '';
  } catch {
    key = '';
  }

  if (!key || !(await adminKeyMatches(secret, key))) {
    return new Response(loginPage('Chave inválida.'), { status: 401, headers: PAGE_HEADERS });
  }

  const cookie = await buildAdminCookieValue(secret, Date.now());
  return new Response(null, {
    status: 303,
    headers: { ...PAGE_HEADERS, location: '/admin', 'set-cookie': adminCookieHeader(cookie) },
  });
};
