/**
 * /api/admin/asaas/pix-key — Onda 3'' (2026-12-09).
 *
 * Cria (ou lista) a chave Pix da conta do Asaas. Sem chave Pix, o Checkout com
 * `PIX` e recusado pelo Asaas — e a chave **nao e uma configuracao de sandbox**:
 * a tela "Minha conta > Configuracoes > Sandbox" nao tem essa opcao. Ela e da
 * conta, criada em "Pix > Minhas chaves" ou por esta API (tipo `EVP`).
 *
 * Restrito ao sandbox: em producao a chave Pix ja existe e nao se mexe.
 */

import type { Env } from '../../../_lib/env';
import { json } from '../../../_lib/env';
import { requireAdmin } from '../../../_lib/admin-auth';
import {
  approveSandboxAccount,
  createPixKey,
  getAccountStatus,
  getCommercialInfo,
  listPixKeys,
} from '../../../_lib/asaas';

function SomenteSandbox(env: Env): Response | null {
  if ((env.ASAAS_ENVIRONMENT ?? 'sandbox').toLowerCase() === 'sandbox') return null;
  return json({ error: 'acao disponivel apenas no sandbox' }, 403);
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const bloqueio = SomenteSandbox(env);
  if (bloqueio) return bloqueio;

  const lista = await listPixKeys(env);
  const conta = await getAccountStatus(env);
  const comercial = await getCommercialInfo(env);
  return json({
    ok: true,
    keys: lista.ok ? lista.keys ?? [] : [],
    erro_listagem: lista.ok ? null : lista.error ?? null,
    conta: conta.ok ? conta.status ?? null : { erro: conta.error ?? null },
    nome_conta: comercial.ok ? comercial.nome ?? null : null,
    empresa: comercial.ok ? comercial.companyName ?? null : null,
    status_conta: comercial.ok ? comercial.status ?? null : null,
    nomes_disponiveis: comercial.ok ? comercial.nomesDisponiveis ?? [] : [],
    motivo_recusa: comercial.ok ? comercial.motivoRecusa ?? null : null,
    site: comercial.ok ? comercial.site ?? null : null,
    campos_comerciais: comercial.ok ? comercial.campos ?? [] : [],
  });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const bloqueio = SomenteSandbox(env);
  if (bloqueio) return bloqueio;

  // A conta do sandbox precisa estar aprovada para a chave Pix existir.
  const aprovacao = await approveSandboxAccount(env);
  if (!aprovacao.ok) {
    return json({ error: `aprovacao da conta falhou: ${aprovacao.error ?? ''}` }, 502);
  }

  const criada = await createPixKey(env);
  if (!criada.ok || !criada.key) {
    return json({ error: criada.error ?? 'falha ao criar a chave Pix' }, 502);
  }
  return json({ ok: true, key: criada.key, conta: aprovacao.status ?? null });
};
