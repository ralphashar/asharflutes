/**
 * GET /api/admin/bling/status — Onda 4.1 (2026-12-11).
 *
 * Estado da conexao para o painel. **Nunca devolve token**: so diz se a conta
 * esta autorizada, ate quando vale a credencial e quais ids de destino estao
 * configurados.
 *
 * Tambem devolve a URL de callback esperada (`redirect_uri`), para o atelie
 * conferir se o que esta cadastrado no Bling aponta para este site — erro
 * comum e silencioso no fluxo OAuth.
 */

import type { Env } from '../../../_lib/env';
import { json } from '../../../_lib/env';
import { requireAdmin } from '../../../_lib/admin-auth';
import { blingConfigurado, lerAuth, lerAutoExport, lerDestino } from '../../../_lib/bling';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const [auth, destino, autoExport] = await Promise.all([lerAuth(env.DB), lerDestino(env.DB), lerAutoExport(env.DB)]);
  const origem = new URL(request.url).origin;

  return json({
    configurado: blingConfigurado(env),
    conectado: Boolean(auth),
    // Datas em ISO para o painel formatar; epoch ms nao ajuda na tela.
    autorizado_em: auth ? new Date(auth.updated_at).toISOString() : null,
    expira_em: auth ? new Date(auth.expires_at).toISOString() : null,
    escopos: auth?.scope ?? null,
    redirect_uri: `${origem}/admin/bling/callback`,
    destino,
    auto_export: autoExport,
  });
};
