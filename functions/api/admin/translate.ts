/**
 * POST /api/admin/translate — Onda 1' (2026-12-09).
 *
 * Traduz um texto em portugues para os idiomas do site usando o Workers AI
 * (`@cf/meta/m2m100-1.2b`, sem retencao de dados). O painel chama isto quando
 * o artesao clica em "Traduzir do PT-BR": os campos por idioma sao preenchidos
 * e continuam editaveis — a traducao e um rascunho, nao a palavra final.
 *
 * A traducao nao e aplicada direto no banco: ela volta para o formulario, e a
 * peca so e gravada quando o artesao salva.
 */

import type { Env } from '../../_lib/env';
import { json, readJson } from '../../_lib/env';
import { requireAdmin } from '../../_lib/admin-auth';

const MODEL = '@cf/meta/m2m100-1.2b';
const SOURCE_LANG = 'pt';
const TARGETS = ['en', 'fr', 'es', 'it'] as const;
const MAX_TEXT = 4000;

function extractTranslation(output: unknown): string | null {
  if (typeof output === 'string') return output.trim() || null;
  if (!output || typeof output !== 'object') return null;
  const record = output as Record<string, unknown>;
  for (const field of ['translated_text', 'text', 'result']) {
    const value = record[field];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const body = await readJson<{ text?: unknown }>(request);
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  if (!text) return json({ error: 'texto vazio' }, 400);
  if (text.length > MAX_TEXT) return json({ error: `texto muito longo (maximo ${MAX_TEXT} caracteres)` }, 400);

  const translations: Record<string, string> = {};
  const errors: Record<string, string> = {};

  for (const target of TARGETS) {
    try {
      const output = await env.AI.run(MODEL, { text, source_lang: SOURCE_LANG, target_lang: target });
      const translated = extractTranslation(output);
      if (translated) translations[target] = translated;
      else errors[target] = 'resposta vazia';
    } catch (error) {
      errors[target] = String(error).slice(0, 200);
    }
  }

  return json({
    translations,
    errors: Object.keys(errors).length > 0 ? errors : undefined,
  });
};
