/**
 * GET /api/admin/bling/pedido?id=27692811872 — Onda 4.2 (2026-12-11).
 *
 * Le de volta um pedido criado no Bling. Serve para o painel conferir o que
 * chegou e, principalmente, **em qual situacao** o pedido entrou — a exportacao
 * nao envia situacao, entao quem decide e' o padrao da conta e isso precisa ser
 * verificado, nao suposto.
 */

import type { Env } from '../../../_lib/env';
import { json } from '../../../_lib/env';
import { requireAdmin } from '../../../_lib/admin-auth';
import { blingFetch } from '../../../_lib/bling';

interface PedidoBling {
  id?: number;
  numero?: number;
  numeroLoja?: string;
  data?: string;
  total?: number;
  situacao?: { id?: number; valor?: number };
  contato?: { id?: number };
  loja?: { id?: number };
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const bruto = (new URL(request.url).searchParams.get('id') ?? '').trim();
  const id = Number(bruto);
  if (!Number.isFinite(id) || id <= 0) return json({ error: 'informe ?id= (numero do pedido no Bling)' }, 400);

  const busca = await blingFetch(env, env.DB, `/pedidos/vendas/${Math.trunc(id)}`);
  if (!busca.ok) return json({ error: busca.error ?? 'falha ao consultar o Bling' }, 502);

  const pedido = (busca.data as { data?: PedidoBling } | null)?.data ?? null;
  if (!pedido) return json({ error: 'pedido nao encontrado na resposta' }, 404);

  return json({
    id: pedido.id ?? null,
    numero: pedido.numero ?? null,
    numeroLoja: pedido.numeroLoja ?? null,
    data: pedido.data ?? null,
    total: pedido.total ?? null,
    situacao: pedido.situacao ?? null,
    contato: pedido.contato ?? null,
    loja: pedido.loja ?? null,
  });
};
