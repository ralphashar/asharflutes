/**
 * GET /api/admin/bling/canais-venda — Onda 4.1 (2026-12-11).
 *
 * Lista os canais de venda da conta. O `id` de um canal e' o valor que o pedido
 * de venda usa em `loja.id`, para a venda aparecer com a origem certa no Bling.
 *
 * Se a conta ainda nao tem um canal "Ashar Flutes", a lista volta vazia — e o
 * campo do painel pode ficar em branco: `loja` **nao e' obrigatorio** no pedido
 * (o schema do Bling nao marca o campo como required), entao o Bling aplica o
 * padrao da conta.
 */

import type { Env } from '../../../_lib/env';
import { json } from '../../../_lib/env';
import { requireAdmin } from '../../../_lib/admin-auth';
import { blingFetch } from '../../../_lib/bling';

interface CanalBling {
  id?: number;
  descricao?: string;
  situacao?: number;
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const resposta = await blingFetch(env, env.DB, '/canais-venda?pagina=1&limite=100');
  if (!resposta.ok) return json({ error: resposta.error ?? 'falha ao consultar o Bling' }, 502);

  const corpo = resposta.data as { data?: CanalBling[] } | null;
  const canais = Array.isArray(corpo?.data) ? corpo!.data! : [];

  return json({
    canais: canais
      .filter((c) => typeof c.id === 'number')
      .map((c) => ({
        id: c.id,
        descricao: c.descricao ?? '',
        habilitado: c.situacao === 1,
      })),
  });
};
