/**
 * GET /api/admin/bling/situacoes — Onda 4.2 (2026-12-11).
 *
 * Lista as situações do módulo de vendas do Bling. Serve para o painel (e para
 * o diagnostico) descobrir o id de **"Em aberto"**, que e' a situação com que o
 * pedido do site deve entrar: o atelie confere antes de faturar.
 *
 * O Bling organiza situações por módulo (`GET /situacoes/modulos`) e cada módulo
 * tem as suas (`GET /situacoes/modulos/{id}`); o id e' da conta, nao um codigo
 * universal.
 */

import type { Env } from '../../../_lib/env';
import { json } from '../../../_lib/env';
import { requireAdmin } from '../../../_lib/admin-auth';
import { blingFetch } from '../../../_lib/bling';

interface Modulo {
  id?: number;
  nome?: string;
  descricao?: string;
}

interface Situacao {
  id?: number;
  nome?: string;
  descricao?: string;
  idModulo?: number;
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const modulos = await blingFetch(env, env.DB, '/situacoes/modulos?pagina=1&limite=100');
  if (!modulos.ok) return json({ error: modulos.error ?? 'falha ao consultar os modulos' }, 502);

  const lista = (modulos.data as { data?: Modulo[] } | null)?.data ?? [];
  // O modulo de vendas aparece como "Vendas" / "Pedidos de venda" conforme a conta.
  const vendas = lista.find((m) => {
    const texto = `${m.nome ?? ''} ${m.descricao ?? ''}`.toLowerCase();
    return texto.includes('vend');
  });

  if (!vendas?.id) {
    return json({ error: 'modulo de vendas nao encontrado', modulos: lista }, 404);
  }

  const situacoes = await blingFetch(env, env.DB, `/situacoes/modulos/${vendas.id}?pagina=1&limite=100`);
  if (!situacoes.ok) return json({ error: situacoes.error ?? 'falha ao consultar as situacoes' }, 502);

  const itens = (situacoes.data as { data?: Situacao[] } | null)?.data ?? [];
  return json({
    modulo: vendas,
    situacoes: itens.map((s) => ({ id: s.id ?? null, nome: s.nome ?? '', descricao: s.descricao ?? '' })),
  });
};
