/**
 * POST /api/admin/bling/disconnect — Onda 4.1 (2026-12-11).
 *
 * Esquece a credencial guardada. O atelie usa isto quando troca o aplicativo no
 * Bling ou quando quer reautorizar do zero.
 *
 * Nao revoga o token no Bling (existe `POST /oauth/revoke` para isso): apagar
 * localmente ja impede qualquer chamada daqui, e a revogacao remota pode ser
 * feita no painel do Bling. Uma chamada a menos no limite de 20/60 s.
 */

import type { Env } from '../../../_lib/env';
import { json } from '../../../_lib/env';
import { requireAdmin } from '../../../_lib/admin-auth';
import { apagarAuth } from '../../../_lib/bling';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  await apagarAuth(env.DB);
  return json({ conectado: false });
};
