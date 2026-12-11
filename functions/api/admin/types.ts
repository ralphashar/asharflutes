/**
 * /api/admin/types — Onda 5.1 (2026-12-11).
 *
 * GET     lista os tipos com quantas pecas usam cada um (painel)
 * POST    cria um tipo          { code, label }
 * DELETE  exclui um tipo        ?code=naf
 *
 * Regras aplicadas aqui (ver `_lib/types.ts`):
 *   * codigo no formato `^[a-z0-9-]{2,20}$` — o mesmo aceito em `pieces.type`;
 *   * codigo unico;
 *   * **nunca** excluir tipo em uso: a resposta 409 diz quantas pecas precisam
 *     trocar de tipo antes.
 *
 * Excluir tipo nao apaga peca nenhuma: `pieces.type` continua gravado, so o
 * botao de filtro deixa de existir. Por isso a regra de uso e' obrigatoria.
 */

import type { Env } from '../../_lib/env';
import { json, readJson } from '../../_lib/env';
import { requireAdmin } from '../../_lib/admin-auth';
import { createPieceType, deletePieceType, listPieceTypesAdmin } from '../../_lib/types';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  try {
    const types = await listPieceTypesAdmin(env.DB);
    return json({ ok: true, types });
  } catch {
    return json({ ok: false, error: 'falha ao listar os tipos' }, 500);
  }
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const body = await readJson<{ code?: unknown; label?: unknown }>(request);
  const resultado = await createPieceType(env.DB, body?.code, body?.label, Date.now());
  if (!resultado.ok) {
    // "ja existe" e' conflito; o resto e' entrada invalida.
    const status = resultado.error.startsWith('ja existe') ? 409 : 400;
    return json({ error: resultado.error }, status);
  }

  return json({ ok: true, code: resultado.code, label: resultado.label }, 201);
};

export const onRequestDelete: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const code = new URL(request.url).searchParams.get('code') ?? '';
  const resultado = await deletePieceType(env.DB, code);
  if (!resultado.ok) {
    const status = resultado.emUso ? 409 : 400;
    return json({ error: resultado.error, em_uso: resultado.emUso ?? 0 }, status);
  }

  return json({ ok: true, code: resultado.code });
};
