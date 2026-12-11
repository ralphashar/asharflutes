/**
 * GET /api/admin/bling/formas-pagamento — Onda 4.1 (2026-12-11).
 *
 * Lista as formas de pagamento da conta do atelie para o painel mostrar por
 * **descricao** em vez de exigir que ele descubra o id na URL do Bling.
 *
 * O id devolvido aqui e' o mesmo que vai em `parcelas[].formaPagamento.id` no
 * pedido de venda. O `tipoPagamento` ajuda a escolher: `3` cartao de credito,
 * `17`/`20` PIX.
 *
 * Nao grava nada e nao devolve token.
 */

import type { Env } from '../../../_lib/env';
import { json } from '../../../_lib/env';
import { requireAdmin } from '../../../_lib/admin-auth';
import { blingFetch } from '../../../_lib/bling';

interface FormaBling {
  id?: number;
  descricao?: string;
  tipoPagamento?: number;
  situacao?: number;
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const resposta = await blingFetch(env, env.DB, '/formas-pagamentos?pagina=1&limite=100');
  if (!resposta.ok) return json({ error: resposta.error ?? 'falha ao consultar o Bling' }, 502);

  const corpo = resposta.data as { data?: FormaBling[] } | null;
  const formas = Array.isArray(corpo?.data) ? corpo!.data! : [];

  return json({
    formas: formas
      .filter((f) => typeof f.id === 'number')
      .map((f) => ({
        id: f.id,
        descricao: f.descricao ?? '',
        tipoPagamento: f.tipoPagamento ?? null,
        ativa: f.situacao === 1,
      })),
  });
};
