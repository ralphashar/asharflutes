/**
 * Autenticacao do painel admin — Onda 1' (2026-12-09).
 *
 * Separada do portao de homologacao de proposito: o portao sera desligado no
 * go-live (`ACCESS_GATE=off`) e nao pode ser o que protege o cadastro de pecas.
 *
 * Segredo: `ADMIN_KEY` (secret do Pages). Cookie `ashar_admin`, HMAC-SHA256 com
 * expiracao, `HttpOnly; Secure; SameSite=Lax`.
 *
 * Separacao de dominio: a assinatura usa o prefixo `admin1.` e a comparacao de
 * chave usa `admin:`. Um cookie de homologacao (`v1.`) nunca valida como admin,
 * nem uma chave de homologacao.
 *
 * Este modulo fica dentro de `functions/` porque o `wrangler pages deploy` nao
 * aplica `.wranglerignore`: qualquer arquivo fora de `functions/` seria enviado
 * como asset estatico. Como nao exporta `onRequest*`, ele nao cria rota.
 */

import { hmacSha256Hex, parseCookies, timingSafeEqual } from './gate';

export const ADMIN_COOKIE = 'ashar_admin';

/** Validade da sessao do admin, em segundos (12 horas). */
export const ADMIN_MAX_AGE = 60 * 60 * 12;

/** Cabecalho exigido em toda chamada de escrita do painel (defesa contra CSRF). */
export const ADMIN_CSRF_HEADER = 'x-admin-request';

export async function adminKeyMatches(secret: string, provided: string): Promise<boolean> {
  const [a, b] = await Promise.all([
    hmacSha256Hex(secret, `admin:${provided}`),
    hmacSha256Hex(secret, `admin:${secret}`),
  ]);
  return timingSafeEqual(a, b);
}

export async function buildAdminCookieValue(secret: string, nowMs: number): Promise<string> {
  const exp = Math.floor(nowMs / 1000) + ADMIN_MAX_AGE;
  const signature = await hmacSha256Hex(secret, `admin1.${exp}`);
  return `admin1.${exp}.${signature}`;
}

export async function verifyAdminCookieValue(
  secret: string,
  value: string | undefined,
  nowMs: number,
): Promise<boolean> {
  if (!value) return false;

  const parts = value.split('.');
  if (parts.length !== 3) return false;

  const [version, expRaw, signature] = parts;
  if (version !== 'admin1') return false;

  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp <= Math.floor(nowMs / 1000)) return false;

  const expected = await hmacSha256Hex(secret, `admin1.${expRaw}`);
  return timingSafeEqual(signature, expected);
}

/** Cabecalho Set-Cookie da sessao do admin. */
export function adminCookieHeader(value: string): string {
  return `${ADMIN_COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${ADMIN_MAX_AGE}`;
}

/** Cabecalho Set-Cookie que encerra a sessao. */
export function adminLogoutCookieHeader(): string {
  return `${ADMIN_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

/**
 * Confere a sessao do admin. Devolve `null` quando autorizado e uma resposta
 * 401/403 quando nao. Nunca revela se o problema foi a chave ou o cookie.
 */
export async function requireAdmin(request: Request, env: { ADMIN_KEY?: string }): Promise<Response | null> {
  const secret = env.ADMIN_KEY;
  if (!secret) {
    return new Response(JSON.stringify({ error: 'painel admin nao configurado' }), {
      status: 503,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  }

  const cookie = parseCookies(request.headers.get('cookie'))[ADMIN_COOKIE];
  const ok = await verifyAdminCookieValue(secret, cookie, Date.now());
  if (!ok) {
    return new Response(JSON.stringify({ error: 'nao autorizado' }), {
      status: 401,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  }

  // Escrita exige o cabecalho proprio do painel: um POST de outra origem nao
  // consegue envia-lo, e o cookie SameSite=Lax nao acompanha POST cross-site.
  if (request.method !== 'GET' && request.headers.get(ADMIN_CSRF_HEADER) !== '1') {
    return new Response(JSON.stringify({ error: 'requisicao invalida' }), {
      status: 403,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  }

  return null;
}
