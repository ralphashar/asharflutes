/**
 * POST /api/admin/orders/tracking — Onda 4.3 (2026-12-11).
 *
 * Grava o link de rastreio de um pedido. Aceita as duas formas que o atelie tem
 * em maos:
 *
 * - **URL completa** (FedEx, DHL, EMS, Sedex): usada como veio;
 * - **codigo solto** (ex.: `LB123456789BR`): o painel monta o link dos Correios.
 *
 * Assim o e-mail nunca sai com um codigo que o comprador nao consegue clicar.
 * Corpo vazio limpa o campo.
 */

import type { Env } from '../../../_lib/env';
import { json, readJson } from '../../../_lib/env';
import { requireAdmin } from '../../../_lib/admin-auth';
import { getOrder, setOrderTracking } from '../../../_lib/db';

/** Rastreamento dos Correios por lista de objetos. */
const CORREIOS = 'https://rastreamento.correios.com.br/app/index.php?objetos=';

/** Converte o que o atelie colou em uma URL https. */
export function linkDeRastreio(bruto: string): string | null {
  const valor = bruto.trim();
  if (!valor) return null;

  if (/^https?:\/\//i.test(valor)) {
    try {
      const url = new URL(valor);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
      // Guarda a URL normalizada, sem espacos acidentais.
      return url.toString();
    } catch {
      return null;
    }
  }

  // Codigo de objeto: letras e numeros, ate 40 (cobre Correios e transportadoras).
  const codigo = valor.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9-]{4,40}$/.test(codigo)) return null;
  return CORREIOS + encodeURIComponent(codigo.toUpperCase());
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const corpo = await readJson<{ order_id?: unknown; tracking?: unknown }>(request);
  if (!corpo || typeof corpo.order_id !== 'string' || !corpo.order_id.startsWith('ASHAR-')) {
    return json({ error: 'order_id invalido' }, 400);
  }
  if (typeof corpo.tracking !== 'string') {
    return json({ error: 'tracking invalido' }, 400);
  }

  const order = await getOrder(env.DB, corpo.order_id.trim());
  if (!order) return json({ error: 'pedido nao encontrado' }, 404);

  const link = linkDeRastreio(corpo.tracking);
  // Texto que nao e' URL nem codigo reconhecivel: recusa em vez de gravar lixo.
  if (corpo.tracking.trim() && !link) {
    return json({ error: 'informe um link https ou o codigo de rastreio' }, 400);
  }

  await setOrderTracking(env.DB, order.id, link);
  return json({ tracking_url: link });
};
