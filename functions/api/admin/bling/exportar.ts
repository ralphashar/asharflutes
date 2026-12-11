/**
 * POST /api/admin/bling/exportar — Onda 4.2 (2026-12-11).
 *
 * Envia um pedido pago ao Bling: cria (ou reaproveita) o contato e cria o pedido
 * de venda com as parcelas. **Nao emite nota** — o atelie fatura no painel.
 *
 * Corpo: `{ order_id: "ASHAR-1300-XXXXXXXX" }`.
 *
 * Recusa de proposito:
 *   - pedido que nao esta `paid` (inclusive `paid_pending_review`, que exige
 *     decisao do atelie);
 *   - pedido ja exportado (idempotencia: `bling_order_id` preenchido).
 *
 * A funcao de exportacao nao lanca: devolve o motivo e grava em
 * `orders.bling_export_error`, que o painel mostra.
 */

import type { Env } from '../../../_lib/env';
import { json, readJson } from '../../../_lib/env';
import { requireAdmin } from '../../../_lib/admin-auth';
import { exportarPedido } from '../../../_lib/bling-export';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const corpo = await readJson<{ order_id?: unknown }>(request);
  if (!corpo || typeof corpo.order_id !== 'string' || !corpo.order_id.startsWith('ASHAR-')) {
    return json({ error: 'order_id invalido' }, 400);
  }

  const resultado = await exportarPedido(env, corpo.order_id.trim());
  if (!resultado.ok) return json(resultado, 502);
  return json(resultado);
};
