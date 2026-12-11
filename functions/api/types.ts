/**
 * GET /api/types — Onda 5.1 (2026-12-11).
 *
 * Lista os tipos de flauta cadastrados, na ordem que o painel definiu. A
 * vitrine monta os botoes de filtro com esta resposta (antes eram fixos no
 * HTML) e o painel usa a mesma lista para o seletor da peca.
 *
 * Publico de proposito: e' dado de vitrine, como o catalogo. Sem cache no
 * navegador (`no-store`), para um tipo novo aparecer no proximo carregamento.
 */

import type { Env } from '../_lib/env';
import { json } from '../_lib/env';
import { listPieceTypes } from '../_lib/types';

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  try {
    const types = await listPieceTypes(env.DB);
    return json({ ok: true, types });
  } catch {
    return json({ ok: false, error: 'falha ao listar os tipos', types: [] }, 500);
  }
};
