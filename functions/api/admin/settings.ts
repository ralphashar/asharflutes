/**
 * /api/admin/settings — Onda 1' (2026-12-09).
 *
 * GET  devolve o spread vigente (fracao: 0.05 = 5%)
 * PUT  altera o spread; faixa aceita de 0 a 0.5 (0% a 50%)
 *
 * O spread e o unico parametro comercial que o painel controla. O cambio do dia
 * vem da fonte externa e fica em `fx_rates`.
 */

import type { Env } from '../../_lib/env';
import { json, readJson } from '../../_lib/env';
import { requireAdmin } from '../../_lib/admin-auth';
import { getSpread, MAX_SPREAD, parseSpread } from '../../_lib/pricing';
import { setSetting } from '../../_lib/db';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  return json({ fx_spread: await getSpread(env.DB, env), max_spread: MAX_SPREAD });
};

export const onRequestPut: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const body = await readJson<{ fx_spread?: unknown }>(request);
  if (!body) return json({ error: 'corpo invalido' }, 400);

  const spread = parseSpread(body.fx_spread);
  if (spread === null) return json({ error: `fx_spread invalido: use de 0 a ${MAX_SPREAD}` }, 400);

  await setSetting(env.DB, 'fx_spread', String(spread));
  return json({ fx_spread: spread });
};
