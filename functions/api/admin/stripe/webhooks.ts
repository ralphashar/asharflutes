/**
 * GET /api/admin/stripe/webhooks — Onda 2' (diagnostico).
 *
 * Lista os endpoints de webhook da conta Stripe com os eventos inscritos.
 * Existe para responder a uma pergunta que travou a homologacao: se
 * `checkout.session.completed` nao esta inscrito, o webhook so avisa
 * expiracao e a venda nunca fecha.
 */

import type { Env } from '../../../_lib/env';
import { json, readJson } from '../../../_lib/env';
import { requireAdmin } from '../../../_lib/admin-auth';
import { listEventDestinations, listWebhookEndpoints, updateEventDestination } from '../../../_lib/stripe';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  if (!env.STRIPE_SECRET_KEY) return json({ error: 'Stripe nao configurado' }, 503);

  const legados = await listWebhookEndpoints(env.STRIPE_SECRET_KEY);
  const novos = await listEventDestinations(env.STRIPE_SECRET_KEY);

  return json({
    ok: true,
    endpoints: legados.ok ? legados.endpoints ?? [] : [],
    erro_legados: legados.ok ? null : legados.error ?? null,
    destinos: novos.ok ? novos.destinations ?? [] : [],
    erro_destinos: novos.ok ? null : novos.error ?? null,
  });
};

/**
 * Inscreve (ou remove) eventos em um destino de eventos.
 *
 * Body: { destination_id, events: ['v1.checkout.session.completed', ...] }
 */
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  if (!env.STRIPE_SECRET_KEY) return json({ error: 'Stripe nao configurado' }, 503);

  const body = await readJson<{ destination_id?: unknown; events?: unknown }>(request);
  const destinationId = typeof body?.destination_id === 'string' ? body.destination_id.trim() : '';
  const events = Array.isArray(body?.events) ? (body.events as unknown[]).filter((e): e is string => typeof e === 'string') : [];
  if (!destinationId || events.length === 0) {
    return json({ error: 'informe destination_id e events' }, 400);
  }

  const resultado = await updateEventDestination(env.STRIPE_SECRET_KEY, destinationId, events);
  if (!resultado.ok) return json({ error: resultado.error ?? 'falha ao atualizar' }, 502);

  return json({ ok: true, destination_id: destinationId, events });
};
