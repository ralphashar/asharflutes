/**
 * Portão de acesso de homologação — Onda 0.5 (2026-12-09).
 *
 * Objetivo: enquanto o site não está no ar, ninguém de fora acessa nem rastreia
 * o projeto Pages. Só passam:
 *   - as rotas de webhook (a validação real é assinatura/token dentro do handler);
 *   - quem tem um cookie válido emitido por /acesso com a chave de homologação.
 *
 * Nada aqui é segredo: a chave vive em secret do Pages (HOMOLOGACAO_KEY) e o
 * cookie é um HMAC com expiração, verificado no servidor.
 *
 * Este módulo fica dentro de `functions/` de propósito: o `wrangler pages deploy`
 * NÃO aplica `.wranglerignore` (verificado em 2026-12-09), então qualquer arquivo
 * fora de `functions/` seria enviado como asset estático e servido em produção.
 * Como não exporta `onRequest*`, ele não cria rota.
 */

/** Nome do cookie de homologação. */
export const COOKIE_NAME = 'ashar_homolog';

/** Validade do cookie, em segundos (7 dias). */
export const COOKIE_MAX_AGE = 60 * 60 * 24 * 7;

/** Rotas liberadas mesmo com o portão ligado. Comparação EXATA, após normalizar. */
export const PUBLIC_PATHS: ReadonlySet<string> = new Set([
  '/acesso',
  '/api/webhook/stripe',
  '/api/webhook/asaas',
]);

export const ROBOTS = 'noindex, nofollow';

const encoder = new TextEncoder();

/**
 * Normaliza o caminho da requisição antes de qualquer comparação:
 * decodifica escapes, resolve `.` e `..` e colapsa barras duplicadas.
 * Devolve `null` quando o caminho é malformado ou tenta escapar da raiz —
 * nesse caso o portão nega.
 */
export function normalizePath(rawPathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawPathname);
  } catch {
    return null;
  }

  if (decoded.includes('\0') || decoded.includes('\\')) {
    return null;
  }

  const parts: string[] = [];
  for (const segment of decoded.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (parts.length === 0) return null;
      parts.pop();
      continue;
    }
    parts.push(segment);
  }

  return '/' + parts.join('/');
}

/** Lê o header Cookie em um mapa simples. */
export function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;

  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    if (!name) continue;
    out[name] = part.slice(idx + 1).trim();
  }

  return out;
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** HMAC-SHA256 em hexadecimal. */
export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return toHex(await crypto.subtle.sign('HMAC', key, encoder.encode(message)));
}

/** Comparação em tempo constante (as duas strings precisam ter o mesmo tamanho). */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Compara a chave informada com a chave configurada sem vazar tamanho nem
 * conteúdo: as duas passam por HMAC antes da comparação.
 */
export async function keyMatches(secret: string, provided: string): Promise<boolean> {
  const [a, b] = await Promise.all([
    hmacSha256Hex(secret, `acesso:${provided}`),
    hmacSha256Hex(secret, `acesso:${secret}`),
  ]);
  return timingSafeEqual(a, b);
}

/** Gera o valor do cookie: versão + expiração + assinatura. */
export async function buildCookieValue(secret: string, nowMs: number): Promise<string> {
  const exp = Math.floor(nowMs / 1000) + COOKIE_MAX_AGE;
  const signature = await hmacSha256Hex(secret, `v1.${exp}`);
  return `v1.${exp}.${signature}`;
}

/** Valida o cookie: formato, expiração e assinatura. */
export async function verifyCookieValue(
  secret: string,
  value: string | undefined,
  nowMs: number,
): Promise<boolean> {
  if (!value) return false;

  const parts = value.split('.');
  if (parts.length !== 3) return false;

  const [version, expRaw, signature] = parts;
  if (version !== 'v1') return false;

  const exp = Number(expRaw);
  if (!Number.isFinite(exp) || exp <= Math.floor(nowMs / 1000)) return false;

  const expected = await hmacSha256Hex(secret, `v1.${expRaw}`);
  return timingSafeEqual(signature, expected);
}

const PAGE_403 = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Acesso restrito</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center;
         font-family: system-ui, sans-serif; background: #fff; color: #222; }
  main { max-width: 30rem; padding: 2rem; text-align: center; }
  h1 { font-size: 1.1rem; font-weight: 600; margin: 0 0 .75rem; }
  p { margin: 0; font-size: .95rem; line-height: 1.5; color: #555; }
</style>
</head>
<body>
<main>
  <h1>Acesso restrito</h1>
  <p>Este endereço está em homologação e não está aberto ao público.</p>
</main>
</body>
</html>
`;

/** Resposta 403 neutra: não revela nada sobre o site, não é indexável. */
export function forbidden(): Response {
  return new Response(PAGE_403, {
    status: 403,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-robots-tag': ROBOTS,
      'referrer-policy': 'no-referrer',
    },
  });
}

/**
 * Acrescenta os cabeçalhos de não indexação e de não cache a uma resposta já
 * pronta. Enquanto o portão está ligado, nada do que sai daqui deve ficar no
 * cache de borda: evita servir conteúdo velho para quem tem o cookie (já
 * observado no alias de homologação) e evita reaproveitar resposta de uma
 * sessão autenticada.
 */
export async function withNoIndex(responsePromise: Promise<Response>): Promise<Response> {
  const response = await responsePromise;
  const headers = new Headers(response.headers);
  headers.set('x-robots-tag', ROBOTS);
  headers.set('cache-control', 'no-store');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
