/**
 * GET /admin — Onda 1' (2026-12-09).
 *
 * Painel de cadastro de pecas. Uma tela, sem build step: o HTML vem de
 * `_lib/admin-page.ts` e o navegador fala com `/api/admin/*`.
 *
 * Nao depende do portao de homologacao: a sessao e a do admin (`ADMIN_KEY`).
 * Enquanto o portao estiver ligado, `/admin` continua exigindo tambem o cookie
 * de homologacao — consequencia do portao, nao protecao do painel.
 */

import type { Env } from '../_lib/env';
import { ADMIN_COOKIE, verifyAdminCookieValue } from '../_lib/admin-auth';
import { PAGE_HEADERS, loginPage, panelPage } from '../_lib/admin-page';
import { parseCookies } from '../_lib/gate';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const secret = env.ADMIN_KEY;
  const cookie = secret ? parseCookies(request.headers.get('cookie'))[ADMIN_COOKIE] : undefined;
  const authorized = secret ? await verifyAdminCookieValue(secret, cookie, Date.now()) : false;

  const body = authorized ? panelPage() : loginPage();
  return new Response(body, { status: authorized ? 200 : 401, headers: PAGE_HEADERS });
};
