/**
 * `state` do OAuth do Bling (Onda 4.1).
 *
 * O `state` existe para o callback recusar uma autorizacao que o atelie nao
 * iniciou (CSRF no fluxo OAuth). Ele e' aleatorio, vai para o Bling na URL e
 * volta no retorno; o cookie assinado e' a metade que prova que fomos nos que
 * pedimos.
 *
 * Formato: `bst1.<exp>.<state>.<hmac>` — HMAC-SHA256 de `bst1.<exp>.<state>`
 * com a `ADMIN_KEY`. Validade de 10 minutos, que e' o tempo de alguem autorizar
 * no Bling e voltar.
 */

import { hmacSha256Hex, parseCookies, timingSafeEqual } from './gate';

export const BLING_STATE_COOKIE = 'ashar_bling_state';
export const BLING_STATE_MAX_AGE = 600;

/** 32 bytes em hexadecimal, sem depender de `crypto.randomUUID`. */
export function gerarState(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function buildStateCookie(
  secret: string,
  state: string,
  agoraMs = Date.now(),
): Promise<string> {
  const exp = Math.floor(agoraMs / 1000) + BLING_STATE_MAX_AGE;
  const assinatura = await hmacSha256Hex(secret, `bst1.${exp}.${state}`);
  const valor = `bst1.${exp}.${state}.${assinatura}`;
  return `${BLING_STATE_COOKIE}=${valor}; Path=/admin; HttpOnly; Secure; SameSite=Lax; Max-Age=${BLING_STATE_MAX_AGE}`;
}

/** Cookie que apaga o state (depois de usar). */
export function limparStateCookie(): string {
  return `${BLING_STATE_COOKIE}=; Path=/admin; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

/** Confere o cookie e devolve o `state` esperado, ou null. */
export async function stateDoCookie(
  secret: string,
  headerCookie: string | null,
  agoraMs = Date.now(),
): Promise<string | null> {
  const valor = parseCookies(headerCookie)[BLING_STATE_COOKIE];
  if (!valor) return null;

  const partes = valor.split('.');
  if (partes.length !== 4) return null;

  const [versao, expRaw, state, assinatura] = partes;
  if (versao !== 'bst1') return null;

  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp <= Math.floor(agoraMs / 1000)) return null;

  const esperada = await hmacSha256Hex(secret, `bst1.${expRaw}.${state}`);
  if (!timingSafeEqual(assinatura, esperada)) return null;

  return state;
}
