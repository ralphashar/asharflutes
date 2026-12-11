/**
 * /api/admin/pieces — Onda 1' (2026-12-09).
 *
 * GET    lista todas as pecas (inclusive ocultas) para o painel
 * POST   cadastra uma peca nova
 * PATCH  altera uma peca existente
 *
 * Nao existe DELETE: o painel nao apaga nada. Para tirar uma peca da vitrine
 * use `status: 'hidden'`; para registrar uma venda manual, `status: 'sold'`.
 *
 * O preco entra em reais (`price_brl`) e e gravado em centavos.
 */

import type { Env } from '../../_lib/env';
import { json, readJson } from '../../_lib/env';
import { requireAdmin } from '../../_lib/admin-auth';
import { ADMIN_STATUSES, getOrdersByIds, getPiece, listAllPieces, markOrder, type PieceRow } from '../../_lib/db';
import { apagarSubstituidas } from '../../_lib/r2';
import { pieceTypeExists } from '../../_lib/types';

const ID_RE = /^\d{1,4}$/;
const TYPE_RE = /^[a-z0-9-]{2,20}$/;
const VIDEO_KEY_RE = /^[A-Za-z0-9_-]{1,40}\.(mp4|webm|mov)$/;
const IMAGE_KEY_RE = /^[A-Za-z0-9_-]{1,40}\.(jpg|jpeg|png|webp)$/;
const MAX_PRICE_BRL = 1_000_000;

interface PieceInput {
  id?: unknown;
  type?: unknown;
  type_label?: unknown;
  price_brl?: unknown;
  title?: unknown;
  desc?: unknown;
  length?: unknown;
  tuning?: unknown;
  video_key?: unknown;
  poster_key?: unknown;
  photo_key?: unknown;
  sku?: unknown;
  status?: unknown;
}

interface NormalizedPiece {
  id: string;
  type: string;
  type_label: string;
  price_brl: number;
  title_pt: string;
  title_en: string | null;
  title_fr: string | null;
  title_es: string | null;
  title_it: string | null;
  desc_pt: string;
  desc_en: string | null;
  desc_fr: string | null;
  desc_es: string | null;
  desc_it: string | null;
  length: string | null;
  tuning: string | null;
  video_key: string | null;
  poster_key: string | null;
  photo_key: string | null;
  sku: string | null;
  status: string | null;
}

type Result = { ok: true; data: NormalizedPiece } | { ok: false; error: string };

function requiredText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) return null;
  return trimmed;
}

function optionalText(value: unknown, max: number): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length > max) return null;
  return trimmed || null;
}

function langField(source: unknown, lang: string, max: number, required: boolean): string | null | undefined {
  const map = source as Record<string, unknown> | undefined;
  if (!map || typeof map !== 'object') return required ? null : undefined;
  const value = map[lang];
  if (required) return requiredText(value, max);
  return optionalText(value, max);
}

function normalizeId(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const raw = String(value).trim();
  if (!ID_RE.test(raw)) return null;
  return raw.padStart(3, '0');
}

function normalize(input: PieceInput, requireId: boolean): Result {
  const id = normalizeId(input.id);
  if (requireId && !id) return { ok: false, error: 'id invalido: use de 1 a 4 digitos' };

  const type = typeof input.type === 'string' ? input.type.trim().toLowerCase() : '';
  if (!TYPE_RE.test(type)) return { ok: false, error: 'type invalido' };

  const typeLabel = requiredText(input.type_label, 40);
  if (!typeLabel) return { ok: false, error: 'type_label obrigatorio (ate 40 caracteres)' };

  const reais = Number(input.price_brl);
  if (!Number.isFinite(reais) || reais <= 0 || reais > MAX_PRICE_BRL) {
    return { ok: false, error: 'price_brl invalido' };
  }

  const titlePt = langField(input.title, 'pt', 200, true);
  if (!titlePt) return { ok: false, error: 'title.pt obrigatorio (ate 200 caracteres)' };

  const descPt = langField(input.desc, 'pt', 2000, true);
  if (!descPt) return { ok: false, error: 'desc.pt obrigatorio (ate 2000 caracteres)' };

  const videoKey = optionalText(input.video_key, 80);
  if (videoKey && !VIDEO_KEY_RE.test(videoKey)) return { ok: false, error: 'video_key invalido' };

  const posterKey = optionalText(input.poster_key, 80);
  if (posterKey && !IMAGE_KEY_RE.test(posterKey)) return { ok: false, error: 'poster_key invalido' };

  const photoKey = optionalText(input.photo_key, 80);
  if (photoKey && !IMAGE_KEY_RE.test(photoKey)) return { ok: false, error: 'photo_key invalido' };

  // SKU: o `codigo` do produto no Bling. Aceita letras, numeros, ponto, hifen e
  // sublinhado (o que o Bling aceita e o que aparece nas planilhas do atelie).
  const sku = optionalText(input.sku, 60);
  if (sku && !/^[A-Za-z0-9._-]{1,60}$/.test(sku)) {
    return { ok: false, error: 'sku invalido: use letras, numeros, ponto, hifen ou sublinhado (ate 60)' };
  }

  let status: string | null = null;
  if (input.status !== undefined && input.status !== null && input.status !== '') {
    if (typeof input.status !== 'string' || !(ADMIN_STATUSES as readonly string[]).includes(input.status)) {
      return { ok: false, error: 'status invalido' };
    }
    status = input.status;
  }

  const optional = (lang: string, source: unknown, max: number) => langField(source, lang, max, false) ?? null;

  return {
    ok: true,
    data: {
      id: id ?? '',
      type,
      type_label: typeLabel,
      price_brl: Math.round(reais * 100),
      title_pt: titlePt,
      title_en: optional('en', input.title, 200),
      title_fr: optional('fr', input.title, 200),
      title_es: optional('es', input.title, 200),
      title_it: optional('it', input.title, 200),
      desc_pt: descPt,
      desc_en: optional('en', input.desc, 2000),
      desc_fr: optional('fr', input.desc, 2000),
      desc_es: optional('es', input.desc, 2000),
      desc_it: optional('it', input.desc, 2000),
      length: optionalText(input.length, 40),
      tuning: optionalText(input.tuning, 60),
      video_key: videoKey,
      poster_key: posterKey,
      photo_key: photoKey,
      sku,
      status,
    },
  };
}

function adminView(row: PieceRow) {
  return { ...row, price_brl_reais: row.price_brl / 100 };
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const pieces = await listAllPieces(env.DB);
  const pedidos = await getOrdersByIds(
    env.DB,
    pieces.map((p) => p.order_id).filter((id): id is string => Boolean(id)),
  );

  return json({
    pieces: pieces.map((row) => {
      const pedido = row.order_id ? pedidos.get(row.order_id) : undefined;
      return {
        ...adminView(row),
        pedido: pedido
          ? {
              id: pedido.id,
              status: pedido.status,
              amount: pedido.amount,
              currency: pedido.currency,
              customer_email: pedido.customer_email,
              customer_name: pedido.customer_name,
              shipping_address: pedido.shipping_address,
              gateway_ref: pedido.gateway_ref,
              checkout_link: (pedido as unknown as { checkout_link?: string | null }).checkout_link ?? null,
              retorno: (pedido as unknown as { retorno?: string | null }).retorno ?? null,
            }
          : null,
      };
    }),
  });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const body = await readJson<PieceInput>(request);
  if (!body) return json({ error: 'corpo invalido' }, 400);

  const result = normalize(body, true);
  if (!result.ok) return json({ error: result.error }, 400);
  const p = result.data;

  if (await getPiece(env.DB, p.id)) return json({ error: 'ja existe uma peca com esse id' }, 409);

  // O tipo precisa existir em `piece_types`: e' a mesma lista que alimenta o
  // seletor do painel e os botoes de filtro da vitrine.
  if (!(await pieceTypeExists(env.DB, p.type))) {
    return json({ error: 'tipo nao cadastrado: cadastre o tipo antes de usar na peca' }, 400);
  }

  const now = Date.now();
  await env.DB.prepare(
    'INSERT INTO pieces (id, type, type_label, status, price_brl, title_pt, title_en, title_fr, title_es, title_it, ' +
      'desc_pt, desc_en, desc_fr, desc_es, desc_it, length, tuning, video_key, poster_key, photo_key, sku, ' +
      'created_at, updated_at) ' +
      'VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23)',
  )
    .bind(
      p.id,
      p.type,
      p.type_label,
      p.status ?? 'available',
      p.price_brl,
      p.title_pt,
      p.title_en,
      p.title_fr,
      p.title_es,
      p.title_it,
      p.desc_pt,
      p.desc_en,
      p.desc_fr,
      p.desc_es,
      p.desc_it,
      p.length,
      p.tuning,
      p.video_key,
      p.poster_key,
      p.photo_key,
      p.sku,
      now,
      now,
    )
    .run();

  const row = await getPiece(env.DB, p.id);
  return json({ piece: row ? adminView(row) : null }, 201);
};

export const onRequestPatch: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const body = await readJson<PieceInput>(request);
  if (!body) return json({ error: 'corpo invalido' }, 400);

  const result = normalize(body, true);
  if (!result.ok) return json({ error: result.error }, 400);
  const p = result.data;

  const current = await getPiece(env.DB, p.id);
  if (!current) return json({ error: 'peca nao encontrada' }, 404);

  // Mesmo guard do cadastro: a peca nao pode apontar para um tipo inexistente.
  if (!(await pieceTypeExists(env.DB, p.type))) {
    return json({ error: 'tipo nao cadastrado: cadastre o tipo antes de usar na peca' }, 400);
  }

  // Mudanca de status numa peca reservada: e o atelie decidindo, na mao.
  // O cliente pode ter pago (webhook chegando depois), ou pode ter cancelado.
  // Nao ha travamento: escolher 'sold' encerra a reserva e marca o pedido como
  // pago; escolher 'available' ou 'hidden' devolve a peca e cancela o pedido.
  const novoStatus = p.status ?? current.status;
  const mudandoStatus = novoStatus !== current.status;
  const encerraReserva = current.status === 'reserved' && mudandoStatus;

  const now = Date.now();
  await env.DB.prepare(
    'UPDATE pieces SET type = ?2, type_label = ?3, status = ?4, price_brl = ?5, title_pt = ?6, title_en = ?7, ' +
      'title_fr = ?8, title_es = ?9, title_it = ?10, desc_pt = ?11, desc_en = ?12, desc_fr = ?13, desc_es = ?14, ' +
      'desc_it = ?15, length = ?16, tuning = ?17, video_key = ?18, poster_key = ?19, photo_key = ?20, sku = ?23, ' +
      'updated_at = ?21, ' +
      'reserved_until = CASE WHEN ?22 THEN NULL ELSE reserved_until END, ' +
      'order_id = CASE WHEN ?22 THEN NULL ELSE order_id END WHERE id = ?1',
  )
    .bind(
      p.id,
      p.type,
      p.type_label,
      novoStatus,
      p.price_brl,
      p.title_pt,
      p.title_en,
      p.title_fr,
      p.title_es,
      p.title_it,
      p.desc_pt,
      p.desc_en,
      p.desc_fr,
      p.desc_es,
      p.desc_it,
      p.length,
      p.tuning,
      p.video_key,
      p.poster_key,
      p.photo_key,
      now,
      encerraReserva ? 1 : 0,
      p.sku,
    )
    .run();

  // A reserva encerrada na mao tambem fecha o pedido: 'sold' significa
  // pagamento confirmado; 'available' ou 'hidden', pedido sem pagamento.
  if (encerraReserva && current.order_id) {
    await markOrder(env.DB, current.order_id, novoStatus === 'sold' ? 'paid' : 'expired');
  }

  // Midia que deixou de ser usada sai do bucket: subir um video novo descarta
  // o anterior em vez de deixar o arquivo velho ocupando espaco para sempre.
  // A chave igual nao e' tocada (salvar sem trocar nada nao apaga o video).
  const removidas = await apagarSubstituidas(
    env,
    { video: current.video_key, poster: current.poster_key, photo: current.photo_key },
    { video: p.video_key, poster: p.poster_key, photo: p.photo_key },
  );

  const row = await getPiece(env.DB, p.id);
  return json({ piece: row ? adminView(row) : null, midias_apagadas: removidas });
};
