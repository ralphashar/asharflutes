-- Onda 5.1 (2026-12-11): tipos de flauta cadastraveis, usados como filtro.
--
-- Por que existe: antes os tipos eram fixos em dois lugares (os botoes do
-- `index.html` e o `<select>` do painel), sempre os mesmos quatro. O atelie
-- precisa criar um tipo novo (ex.: `bansuri-alto`) sem editar codigo e sem
-- deploy, e tirar da vitrine um tipo que nao e' mais usado.
--
-- Regras:
--   * `code` e' o valor gravado em `pieces.type` — letras minusculas, numeros e
--     hifen, de 2 a 20 caracteres (mesma regra do `TYPE_RE` em
--     `functions/api/admin/pieces.ts`).
--   * `label` e' o texto do botao de filtro na vitrine (ex.: "Native Flute (NAF)").
--   * `sort` ordena os botoes; empate cai no `code`.
--   * Excluir um tipo so e' permitido quando **nenhuma peca** usa o codigo. A
--     checagem e' feita na API, nao no banco: apagar um tipo em uso deixaria a
--     peca com um filtro inexistente.
--
-- Nao aparece na vitrine como dado: o site le a lista por `/api/types`.
--
-- Como aplicar:
--   local:  wrangler d1 migrations apply DB --local
--   remoto: wrangler d1 migrations apply DB --remote   (com backup antes)
--
-- Como desfazer:
--   DROP TABLE piece_types;
--   (as pecas continuam com o `type` que ja tinham; so os botoes de filtro
--    deixam de ser cadastraveis e voltam a depender do HTML)

CREATE TABLE IF NOT EXISTS piece_types (
  code       TEXT PRIMARY KEY,
  label      TEXT NOT NULL,
  sort       INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

-- Os quatro tipos que estavam fixos no HTML, com o mesmo rotulo que a vitrine
-- ja mostrava — assim nada muda visualmente depois da migracao.
INSERT OR IGNORE INTO piece_types (code, label, sort, created_at) VALUES
  ('naf',        'Native Flute (NAF)', 1, CAST(strftime('%s','now') AS INTEGER) * 1000),
  ('bansuri',    'Bansuri',            2, CAST(strftime('%s','now') AS INTEGER) * 1000),
  ('shakuhachi', 'Shakuhachi',         3, CAST(strftime('%s','now') AS INTEGER) * 1000),
  ('transverse', 'Transverse',         4, CAST(strftime('%s','now') AS INTEGER) * 1000);
