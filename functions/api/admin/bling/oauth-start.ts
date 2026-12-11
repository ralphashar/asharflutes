/**
 * GET /api/admin/bling/oauth-start — Onda 4.1 (2026-12-11).
 *
 * Primeiro passo da autorizacao: gera o `state`, guarda a metade assinada em
 * cookie e manda o atelie para o Bling. Nada de token aqui.
 *
 * So responde a admin autenticado: um link que leva alguem a autorizar a conta
 * do atelie nao pode ser publico.
 *
 * Segredos necessarios: BLING_CLIENT_ID e BLING_CLIENT_SECRET (secrets do
 * Pages). Sem eles responde 503 com a instrucao, em vez de mandar o atelie para
 * uma tela de erro do Bling.
 */

import type { Env } from '../../../_lib/env';
import { json } from '../../../_lib/env';
import { requireAdmin } from '../../../_lib/admin-auth';
import { blingConfigurado, urlDeAutorizacao } from '../../../_lib/bling';
import { buildStateCookie, gerarState } from '../../../_lib/bling-state';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  if (!blingConfigurado(env)) {
    return json(
      { error: 'falta configurar BLING_CLIENT_ID e BLING_CLIENT_SECRET nos secrets do Pages' },
      503,
    );
  }

  const state = gerarState();
  const cookie = await buildStateCookie(env.ADMIN_KEY ?? '', state);

  return new Response(null, {
    status: 302,
    headers: {
      location: urlDeAutorizacao(env, state),
      'set-cookie': cookie,
      'cache-control': 'no-store',
    },
  });
};
