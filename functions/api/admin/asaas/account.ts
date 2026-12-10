/**
 * /api/admin/asaas/account — Onda 3'' (diagnostico e ajuste do sandbox).
 *
 * GET   devolve a situacao comercial da conta do Asaas (status, nome da empresa,
 *       `availableCompanyNames`, motivo da recusa, site).
 * POST  { company_name } renomeia a empresa da conta (round-trip dos dados).
 *
 * Por que existe: no sandbox, o nome com pontuacao ("ASAAS GESTAO FINANCEIRA
 * S.A.") impede a aprovacao automatica e mantem o **Pix desabilitado** — a
 * documentacao do Asaas diz que nomes com numeros ou caracteres especiais
 * afetam a disponibilidade de recursos como o Pix.
 *
 * Restrito ao sandbox: em producao nao se mexe em dado cadastral.
 */

import type { Env } from '../../../_lib/env';
import { json, readJson } from '../../../_lib/env';
import { requireAdmin } from '../../../_lib/admin-auth';
import { getCommercialInfo, updateCommercialInfo } from '../../../_lib/asaas';

function SomenteSandbox(env: Env): Response | null {
  if ((env.ASAAS_ENVIRONMENT ?? 'sandbox').toLowerCase() === 'sandbox') return null;
  return json({ error: 'acao disponivel apenas no sandbox' }, 403);
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const bloqueio = SomenteSandbox(env);
  if (bloqueio) return bloqueio;

  const info = await getCommercialInfo(env);
  if (!info.ok) return json({ error: info.error ?? 'falha ao ler' }, 502);

  return json({
    ok: true,
    nome: info.nome ?? null,
    motivo_recusa: info.motivoRecusa ?? null,
    site: info.site ?? null,
    campos: info.campos ?? [],
  });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const bloqueio = SomenteSandbox(env);
  if (bloqueio) return bloqueio;

  const body = await readJson<{ company_name?: unknown }>(request);
  const nome = typeof body?.company_name === 'string' ? body.company_name.trim() : '';
  if (!nome) return json({ error: 'informe company_name' }, 400);

  const resultado = await updateCommercialInfo(env, nome);
  if (!resultado.ok) return json({ error: resultado.error ?? 'falha ao atualizar' }, 502);

  return json({ ok: true, antes: resultado.antes ?? null, depois: resultado.depois ?? null });
};
