/**
 * POST /api/admin/email-test — Onda 2.7 (2026-12-09).
 *
 * Dispara um e-mail de teste para o destinatario configurado, sem gravar
 * nada no pedido. Serve para conferir se o dominio de envio, o token e o
 * destinatario estao corretos — sem precisar de uma venda de verdade.
 *
 * Protegido como o resto do painel (sessao do admin + header anti-CSRF).
 */

import type { Env } from '../../_lib/env';
import { json } from '../../_lib/env';
import { requireAdmin } from '../../_lib/admin-auth';
import { enviarTeste } from '../../_lib/email';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const origem = new URL(request.url).origin;
  const resultado = await enviarTeste(env, origem);

  if (!resultado.ok) {
    return json({ error: resultado.error ?? 'falha no envio' }, 502);
  }
  return json({ ok: true, message_id: resultado.messageId ?? null });
};
