/**
 * POST /api/admin/bling/config — Onda 4.1 (2026-12-11).
 *
 * Guarda os ids da conta que o pedido de venda usa: a **loja/canal** e as
 * **formas de pagamento** de PIX e cartão. Sao ids do Bling, informados pelo
 * atelie — nada de valor fixo no codigo.
 *
 * Vazio e' valido (limpa o campo): assim o atelie pode desfazer um id errado.
 * Zero e negativo sao recusados, porque id de recurso no Bling comeca em 1.
 */

import type { Env } from '../../../_lib/env';
import { json, readJson } from '../../../_lib/env';
import { requireAdmin } from '../../../_lib/admin-auth';
import { gravarDestino, lerDestino, type BlingDestino } from '../../../_lib/bling';

function idOuNull(valor: unknown): number | null | undefined {
  if (valor === undefined) return undefined; // campo nao enviado: nao mexe
  if (valor === null || valor === '') return null; // limpar
  const numero = Number(valor);
  if (!Number.isFinite(numero) || numero <= 0) return undefined; // invalido
  return Math.trunc(numero);
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const corpo = await readJson<{ loja_id?: unknown; forma_pix?: unknown; forma_cartao?: unknown }>(request);
  if (!corpo) return json({ error: 'corpo invalido' }, 400);

  const atual = await lerDestino(env.DB);
  const proximo: BlingDestino = { ...atual };

  const loja = idOuNull(corpo.loja_id);
  const pix = idOuNull(corpo.forma_pix);
  const cartao = idOuNull(corpo.forma_cartao);

  if (loja === undefined) return json({ error: 'loja_id invalido: use um numero inteiro positivo' }, 400);
  if (pix === undefined) return json({ error: 'forma_pix invalida: use um numero inteiro positivo' }, 400);
  if (cartao === undefined) {
    return json({ error: 'forma_cartao invalida: use um numero inteiro positivo' }, 400);
  }

  if (corpo.loja_id !== undefined) proximo.lojaId = loja;
  if (corpo.forma_pix !== undefined) proximo.formaPix = pix;
  if (corpo.forma_cartao !== undefined) proximo.formaCartao = cartao;

  await gravarDestino(env.DB, proximo);
  return json({ destino: proximo });
};
