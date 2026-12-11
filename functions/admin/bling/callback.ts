/**
 * GET /admin/bling/callback — Onda 4.1 (2026-12-11).
 *
 * Onde o Bling devolve o `authorization_code`. Tres cuidados:
 *
 * 1. **O code vale 30 s**: a troca por token e' a primeira coisa que acontece.
 * 2. **O state precisa bater** com o cookie assinado emitido pelo
 *    `oauth-start`; sem isso, uma autorizacao que o atelie nao iniciou seria
 *    aceita (CSRF no fluxo OAuth).
 * 3. **Nada de token na URL ou no HTML**: a credencial vai para o D1 e o
 *    navegador recebe so um redirecionamento de volta ao painel.
 *
 * A rota exige sessao de admin (o atelie esta logado quando clica em
 * "Conectar"). Se a sessao tiver expirado no meio do caminho, a resposta e' uma
 * pagina que manda entrar de novo — nao um JSON de erro.
 */

import type { Env } from '../../_lib/env';
import { verifyAdminCookieValue, ADMIN_COOKIE } from '../../_lib/admin-auth';
import { parseCookies } from '../../_lib/gate';
import { gravarAuth, trocarCodigoPorToken } from '../../_lib/bling';
import { limparStateCookie, stateDoCookie } from '../../_lib/bling-state';

const HTML = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } as const;

function pagina(titulo: string, mensagem: string, status: number): Response {
  const corpo = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${titulo}</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #0b1b11;
         color: #e8e2d4; font-family: system-ui, sans-serif; }
  main { max-width: 32rem; padding: 2rem; text-align: center; }
  h1 { font-size: 1.15rem; margin: 0 0 .75rem; }
  p { margin: 0 0 1rem; line-height: 1.5; color: #b9b3a4; }
  a { color: #dfb074; }
</style>
</head>
<body>
<main>
  <h1>${titulo}</h1>
  <p>${mensagem}</p>
  <p><a href="/admin">Voltar ao painel</a></p>
</main>
</body>
</html>`;
  return new Response(corpo, { status, headers: HTML });
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const agora = Date.now();

  // 1. Sessao do painel (a mesma que abriu o oauth-start).
  const secret = env.ADMIN_KEY;
  const cookie = secret ? parseCookies(request.headers.get('cookie'))[ADMIN_COOKIE] : undefined;
  const autorizado = secret ? await verifyAdminCookieValue(secret, cookie, agora) : false;
  if (!autorizado) {
    return pagina(
      'Sessão do painel expirada',
      'Entre no painel novamente e clique em "Conectar ao Bling". Nada foi autorizado.',
      401,
    );
  }

  const url = new URL(request.url);
  const erro = url.searchParams.get('error');
  if (erro) {
    return new Response(null, {
      status: 302,
      headers: {
        location: '/admin?bling=recusado',
        'set-cookie': limparStateCookie(),
        'cache-control': 'no-store',
      },
    });
  }

  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code || !state) {
    return pagina('Retorno incompleto', 'O Bling não devolveu o código de autorização. Tente de novo.', 400);
  }

  // 2. O state tem que ser o que este navegador recebeu.
  const esperado = await stateDoCookie(secret ?? '', request.headers.get('cookie'), agora);
  if (!esperado || esperado !== state) {
    return pagina(
      'Autorização não reconhecida',
      'O código de retorno não corresponde a uma autorização iniciada neste navegador. Comece de novo pelo painel.',
      400,
    );
  }

  // 3. Troca o code por token (ele expira em 30 s).
  const troca = await trocarCodigoPorToken(env, code);
  if (!troca.ok) {
    return pagina(
      'Não foi possível concluir a conexão',
      `O Bling recusou a troca do código: ${escapar(troca.error)}. Tente conectar de novo.`,
      502,
    );
  }

  await gravarAuth(env.DB, troca.data, agora);

  return new Response(null, {
    status: 302,
    headers: {
      location: '/admin?bling=conectado',
      'set-cookie': limparStateCookie(),
      'cache-control': 'no-store',
    },
  });
};

/**
 * Escapa o texto que vem de fora antes de entrar no HTML.
 *
 * Aceita `unknown` de proposito: a mensagem pode chegar como string, objeto ou
 * ate `null` (o Bling nao tem um formato unico de erro) e o `String()` aqui
 * evita uma excecao dentro do tratamento de erro — que foi um 1101 real.
 */
function escapar(valor: unknown): string {
  return String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .slice(0, 300);
}
