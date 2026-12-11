/**
 * Midia no R2 — Onda 2.9 (2026-12-11).
 *
 * Concentra o caminho da chave e a remocao. O binding `VIDEOS` ja tem
 * `delete()`, entao nao ha credencial de API envolvida aqui — e a Function
 * apaga o objeto direto.
 *
 * Regra das pastas (a mesma do upload):
 *   videos/<chave>.mp4|webm|mov
 *   imagens/<chave>.jpg|png|webp
 */

import type { Env } from './env';

const EXTENSOES_VIDEO = ['mp4', 'webm', 'mov'];

/** Caminho do objeto no bucket, a partir da chave guardada no D1. */
export function caminhoR2(key: string): string {
  const extensao = key.slice(key.lastIndexOf('.') + 1).toLowerCase();
  return EXTENSOES_VIDEO.includes(extensao) ? `videos/${key}` : `imagens/${key}`;
}

/**
 * Apaga uma midia do bucket. Nunca lanca: apagar midia nao pode derrubar o
 * salvamento da peca (o vinculo novo e' o que importa; o orfao, se sobrar,
 * aparece na lista e pode ser apagado depois).
 */
export async function apagarMidia(env: Env, key: string | null | undefined): Promise<boolean> {
  if (!key) return false;
  try {
    await env.VIDEOS.delete(caminhoR2(key));
    return true;
  } catch (erro) {
    console.error('[r2] falha ao apagar', key, String(erro));
    return false;
  }
}

/**
 * Apaga as midias que deixaram de ser usadas pela peca.
 *
 * Compara o que estava gravado com o que acabou de ser salvo: a chave que
 * mudou (ou foi removida) e' apagada do bucket. A chave igual nao e' tocada —
 * senao um "Salvar" sem trocar nada apagaria o video da peca.
 */
export async function apagarSubstituidas(
  env: Env,
  antes: { video?: string | null; poster?: string | null; photo?: string | null },
  depois: { video?: string | null; poster?: string | null; photo?: string | null },
): Promise<string[]> {
  const removidas: string[] = [];
  const pares: Array<[string | null | undefined, string | null | undefined]> = [
    [antes.video, depois.video],
    [antes.poster, depois.poster],
    [antes.photo, depois.photo],
  ];

  for (const [velha, nova] of pares) {
    if (velha && velha !== nova) {
      if (await apagarMidia(env, velha)) removidas.push(velha);
    }
  }

  return removidas;
}
