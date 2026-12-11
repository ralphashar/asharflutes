/**
 * GET /api/admin/bling/produto?codigo=52758 — Onda 4.2 (2026-12-11).
 *
 * Diagnóstico do vínculo de produto: mostra o que o Bling devolve ao procurar o
 * SKU da peça. Existe porque a exportação depende desse id — quando a busca
 * volta vazia, o item cai no `codigo` e o Bling recusa com
 * "Código dos itens a serem cadastrados já existem".
 *
 * Também serve de conferência rápida para o ateliê: se o SKU da peça não achar
 * nada aqui, ele não vai casar com o produto na nota.
 */

import type { Env } from '../../../_lib/env';
import { json } from '../../../_lib/env';
import { requireAdmin } from '../../../_lib/admin-auth';
import { blingFetch } from '../../../_lib/bling';

interface ProdutoBling {
  id?: number;
  nome?: string;
  codigo?: string;
  situacao?: string;
  preco?: number;
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const codigo = (new URL(request.url).searchParams.get('codigo') ?? '').trim();
  if (!codigo) return json({ error: 'informe ?codigo=' }, 400);

  const busca = await blingFetch(
    env,
    env.DB,
    `/produtos?codigos[]=${encodeURIComponent(codigo)}&criterio=5&pagina=1&limite=5`,
  );

  if (!busca.ok) return json({ error: busca.error ?? 'falha ao consultar o Bling' }, 502);

  const lista = (busca.data as { data?: ProdutoBling[] } | null)?.data ?? [];
  return json({
    codigo,
    encontrados: lista.map((p) => ({
      id: p.id ?? null,
      nome: p.nome ?? '',
      codigo: p.codigo ?? '',
      situacao: p.situacao ?? '',
      preco: p.preco ?? null,
    })),
  });
};
