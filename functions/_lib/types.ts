/**
 * Tipos de flauta (Onda 5.1, 2026-12-11).
 *
 * A lista de tipos vive no D1 (`piece_types`), nao no HTML: o atelie cria e
 * exclui tipos pelo painel, sem deploy. O `code` e' o que fica gravado em
 * `pieces.type`; o `label` e' o texto do botao de filtro.
 *
 * Regras de negocio:
 *   * o codigo precisa caber no `TYPE_RE` do painel de pecas
 *     (`^[a-z0-9-]{2,20}$`) — senao o tipo seria criado e nao poderia ser usado;
 *   * excluir so quando nenhuma peca usa o codigo. A checagem fica aqui porque
 *     o banco nao tem FK (as pecas sao anteriores a esta tabela e migrar com
 *     peca no ar traria risco sem ganho).
 */

/** Linha da tabela, como o site consome. */
export interface PieceTypeRow {
  code: string;
  label: string;
}

/** Linha do painel: inclui quantas pecas usam o tipo. */
export interface PieceTypeAdminRow extends PieceTypeRow {
  sort: number;
  pieces: number;
}

/** Mesma regra do `TYPE_RE` de `api/admin/pieces.ts`. */
export const TYPE_CODE_RE = /^[a-z0-9-]{2,20}$/;

const MAX_LABEL = 40;

/** Lista para a vitrine, na ordem cadastrada. */
export async function listPieceTypes(db: D1Database): Promise<PieceTypeRow[]> {
  const { results } = await db
    .prepare('SELECT code, label FROM piece_types ORDER BY sort ASC, code ASC')
    .all<PieceTypeRow>();
  return results ?? [];
}

/** Lista para o painel, com a contagem de pecas por tipo. */
export async function listPieceTypesAdmin(db: D1Database): Promise<PieceTypeAdminRow[]> {
  const { results } = await db
    .prepare(
      `SELECT t.code, t.label, t.sort,
              (SELECT COUNT(*) FROM pieces p WHERE p.type = t.code) AS pieces
         FROM piece_types t
        ORDER BY t.sort ASC, t.code ASC`,
    )
    .all<PieceTypeAdminRow>();
  return results ?? [];
}

/** `true` quando o codigo existe cadastrado. */
export async function pieceTypeExists(db: D1Database, code: string): Promise<boolean> {
  const row = await db
    .prepare('SELECT 1 AS ok FROM piece_types WHERE code = ?1')
    .bind(code)
    .first<{ ok: number }>();
  return Boolean(row);
}

/** Normaliza o rotulo: obrigatorio, sem espacos sobrando, ate 40 caracteres. */
function normalizeLabel(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const label = value.trim().replace(/\s+/g, ' ');
  if (!label || label.length > MAX_LABEL) return null;
  return label;
}

/** Cria um tipo. Codigo normalizado para minusculas. */
export async function createPieceType(
  db: D1Database,
  rawCode: unknown,
  rawLabel: unknown,
  nowMs: number,
): Promise<{ ok: true; code: string; label: string } | { ok: false; error: string }> {
  const code = typeof rawCode === 'string' ? rawCode.trim().toLowerCase() : '';
  if (!TYPE_CODE_RE.test(code)) {
    return { ok: false, error: 'codigo invalido: minusculas, numeros e hifen, de 2 a 20 caracteres' };
  }

  const label = normalizeLabel(rawLabel);
  if (!label) return { ok: false, error: `rotulo obrigatorio (ate ${MAX_LABEL} caracteres)` };

  const jaExiste = await pieceTypeExists(db, code);
  if (jaExiste) return { ok: false, error: 'ja existe um tipo com esse codigo' };

  const proximo = await db
    .prepare('SELECT COALESCE(MAX(sort), 0) + 1 AS proximo FROM piece_types')
    .first<{ proximo: number }>();

  await db
    .prepare('INSERT INTO piece_types (code, label, sort, created_at) VALUES (?1, ?2, ?3, ?4)')
    .bind(code, label, proximo?.proximo ?? 1, nowMs)
    .run();

  return { ok: true, code, label };
}

/**
 * Exclui um tipo que nao esta em uso.
 *
 * Devolve `emUso` quando ha pecas com o codigo: quem chama decide a mensagem,
 * mas a regra e' a mesma — nunca apagar filtro de peca existente.
 */
export async function deletePieceType(
  db: D1Database,
  rawCode: unknown,
): Promise<{ ok: true; code: string } | { ok: false; error: string; emUso?: number }> {
  const code = typeof rawCode === 'string' ? rawCode.trim().toLowerCase() : '';
  if (!TYPE_CODE_RE.test(code)) return { ok: false, error: 'codigo invalido' };

  const existe = await pieceTypeExists(db, code);
  if (!existe) return { ok: false, error: 'tipo nao encontrado' };

  const uso = await db
    .prepare('SELECT COUNT(*) AS n FROM pieces WHERE type = ?1')
    .bind(code)
    .first<{ n: number }>();
  const emUso = Number(uso?.n ?? 0);
  if (emUso > 0) {
    return {
      ok: false,
      error: `este tipo esta em uso por ${emUso} peca(s); troque o tipo dessas pecas antes de excluir`,
      emUso,
    };
  }

  await db.prepare('DELETE FROM piece_types WHERE code = ?1').bind(code).run();
  return { ok: true, code };
}
