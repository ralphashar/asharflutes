/**
 * POST /api/admin/bling/config — Onda 4.1 (2026-12-11).
 *
 * Guarda os ids da conta que o pedido de venda usa: a **loja/canal** e as
 * **três formas de pagamento** — cartão do Stripe, PIX do Asaas e cartão do
 * Asaas. São adquirentes diferentes e o Bling as controla separadamente;
 * juntar duas numa forma só estragaria a conciliação financeira.
 *
 * Vazio é válido (limpa o campo): assim o ateliê pode desfazer um id errado.
 * Zero e negativo são recusados, porque id de recurso no Bling começa em 1.
 */

import type { Env } from '../../../_lib/env';
import { json, readJson } from '../../../_lib/env';
import { requireAdmin } from '../../../_lib/admin-auth';
import { gravarAutoExport, gravarDestino, lerAutoExport, lerDestino, type BlingDestino } from '../../../_lib/bling';

function idOuNull(valor: unknown): number | null | undefined {
  if (valor === undefined) return undefined; // campo nao enviado: nao mexe
  if (valor === null || valor === '') return null; // limpar
  const numero = Number(valor);
  if (!Number.isFinite(numero) || numero <= 0) return undefined; // invalido
  return Math.trunc(numero);
}

const CAMPOS: Array<{ chave: keyof BlingDestino; nome: string }> = [
  { chave: 'lojaId', nome: 'loja_id' },
  { chave: 'stripeCartao', nome: 'stripe_cartao' },
  { chave: 'asaasPix', nome: 'asaas_pix' },
  { chave: 'asaasCartao', nome: 'asaas_cartao' },
];

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const corpo = await readJson<Record<string, unknown>>(request);
  if (!corpo) return json({ error: 'corpo invalido' }, 400);

  const proximo: BlingDestino = { ...(await lerDestino(env.DB)) };

  for (const campo of CAMPOS) {
    if (!(campo.nome in corpo)) continue;
    const valor = idOuNull(corpo[campo.nome]);
    if (valor === undefined) {
      return json({ error: `${campo.nome} invalido: use um numero inteiro positivo` }, 400);
    }
    proximo[campo.chave] = valor;
  }

  await gravarDestino(env.DB, proximo);

  // Interruptor da exportacao automatica (Onda C): o atelie desliga sem deploy.
  let autoExport = await lerAutoExport(env.DB);
  if (corpo.auto_export !== undefined) {
    if (typeof corpo.auto_export !== 'boolean') {
      return json({ error: 'auto_export invalido: use true ou false' }, 400);
    }
    autoExport = corpo.auto_export;
    await gravarAutoExport(env.DB, autoExport);
  }

  return json({ destino: proximo, auto_export: autoExport });
};
