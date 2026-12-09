/**
 * Página de acesso à homologação — Onda 0.5 (2026-12-09).
 *
 * GET  /acesso          -> formulário (a chave vai por POST, nunca pela URL)
 * POST /acesso          -> confere a chave e emite o cookie de homologação
 * GET  /acesso?sair=1   -> apaga o cookie
 *
 * A chave é um secret do Pages (HOMOLOGACAO_KEY). A comparação é feita por
 * HMAC + tempo constante, para não vazar tamanho nem conteúdo.
 */

import {
  COOKIE_MAX_AGE,
  COOKIE_NAME,
  ROBOTS,
  buildCookieValue,
  keyMatches,
} from './_lib/gate';

interface Env {
  ACCESS_GATE?: string;
  HOMOLOGACAO_KEY?: string;
}

const BASE_HEADERS: Record<string, string> = {
  'cache-control': 'no-store',
  'x-robots-tag': ROBOTS,
  'referrer-policy': 'no-referrer',
};

function page(errorMessage?: string): Response {
  const error = errorMessage
    ? `<p class="erro" role="alert">${errorMessage}</p>`
    : '';

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Homologação — acesso</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center;
         font-family: system-ui, sans-serif; background: #fff; color: #222; }
  form { width: min(22rem, 90vw); padding: 2rem; }
  h1 { font-size: 1.1rem; font-weight: 600; margin: 0 0 1rem; }
  label { display: block; font-size: .9rem; margin-bottom: .35rem; }
  input { width: 100%; padding: .6rem; font-size: 1rem;
          border: 1px solid #bbb; border-radius: 4px; box-sizing: border-box; }
  button { margin-top: 1rem; width: 100%; padding: .65rem; font-size: 1rem;
           border: 0; border-radius: 4px; background: #222; color: #fff; cursor: pointer; }
  .erro { margin: 0 0 1rem; font-size: .9rem; color: #a11; }
</style>
</head>
<body>
<form method="post" action="/acesso" autocomplete="off">
  <h1>Homologação</h1>
  ${error}
  <label for="chave">Chave de acesso</label>
  <input id="chave" name="chave" type="password" required autofocus>
  <button type="submit">Entrar</button>
</form>
</body>
</html>
`;

  return new Response(html, {
    status: errorMessage ? 401 : 200,
    headers: { ...BASE_HEADERS, 'content-type': 'text/html; charset=utf-8' },
  });
}

function redirectWithCookie(cookie: string, maxAge: number): Response {
  return new Response(null, {
    status: 302,
    headers: {
      ...BASE_HEADERS,
      location: '/',
      'set-cookie':
        `${COOKIE_NAME}=${cookie}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`,
    },
  });
}

export const onRequest: PagesFunction<Env> = async (context) => {
  const { request, env } = context;
  const url = new URL(request.url);

  if (url.searchParams.get('sair') === '1') {
    return redirectWithCookie('', 0);
  }

  if (request.method === 'GET') {
    return page();
  }

  if (request.method !== 'POST') {
    return new Response('Method Not Allowed', {
      status: 405,
      headers: { ...BASE_HEADERS, allow: 'GET, POST' },
    });
  }

  const secret = env.HOMOLOGACAO_KEY;
  if (!secret) {
    // Sem chave configurada não há como entrar: nega, sem explicar o motivo.
    return new Response('Forbidden', { status: 403, headers: BASE_HEADERS });
  }

  const contentType = request.headers.get('content-type') ?? '';
  if (
    !contentType.includes('application/x-www-form-urlencoded') &&
    !contentType.includes('multipart/form-data')
  ) {
    return page('Formato de envio inesperado.');
  }

  const form = await request.formData();
  const provided = String(form.get('chave') ?? '');

  if (!(await keyMatches(secret, provided))) {
    return page('Chave incorreta.');
  }

  const value = await buildCookieValue(secret, Date.now());
  return redirectWithCookie(value, COOKIE_MAX_AGE);
};
