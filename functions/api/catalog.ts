/**
 * GET /api/catalog — Onda 1' (2026-12-09).
 *
 * Fonte unica do catalogo para o site. Devolve as pecas com os precos ja
 * calculados no servidor (BRL cadastrado; USD e EUR = cambio do dia + spread).
 * O navegador nao calcula preco nem cambio.
 *
 * Sem cache: o estado de reserva muda no clique e a vitrine precisa refletir.
 *
 * Resposta:
 *   { version, fx: { day, spread, stale } | null, pieces: [ { id, type,
 *     type_label, status, title: {pt,en,fr,es,it}, desc: {...},
 *     specs: { length, tuning }, video_url, poster_url, prices: { brl, usd, eur } } ] }
 */

import type { Env } from '../_lib/env';
import { json } from '../_lib/env';
import { listPublicPieces, releaseExpiredReservations, type PieceRow } from '../_lib/db';
import { computePrices, getDailyRates, getSpread } from '../_lib/pricing';

function text(value: string | null): string {
  return value ?? '';
}

function toPublicPiece(row: PieceRow, prices: { brl: number; usd: number | null; eur: number | null }) {
  return {
    id: row.id,
    type: row.type,
    type_label: row.type_label,
    status: row.status,
    title: {
      pt: row.title_pt,
      en: text(row.title_en) || row.title_pt,
      fr: text(row.title_fr) || row.title_pt,
      es: text(row.title_es) || row.title_pt,
      it: text(row.title_it) || row.title_pt,
    },
    desc: {
      pt: row.desc_pt,
      en: text(row.desc_en) || row.desc_pt,
      fr: text(row.desc_fr) || row.desc_pt,
      es: text(row.desc_es) || row.desc_pt,
      it: text(row.desc_it) || row.desc_pt,
    },
    specs: { length: text(row.length), tuning: text(row.tuning) },
    video_url: row.video_key ? `/api/media/${row.video_key}` : null,
    // A capa e' um frame do proprio video: aparece no card e na imagem de espera.
    poster_url: row.poster_key ? `/api/media/${row.poster_key}` : null,
    prices,
  };
}

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  const now = Date.now();

  await releaseExpiredReservations(env.DB, now);

  const [pieces, fx, spread] = await Promise.all([
    listPublicPieces(env.DB),
    getDailyRates(env.DB, env, now),
    getSpread(env.DB, env),
  ]);

  const publicPieces = pieces.map((row) => toPublicPiece(row, computePrices(row.price_brl, fx, spread)));
  const latest = pieces.reduce((max, row) => Math.max(max, row.updated_at), 0);

  return json({
    version: `${new Date(latest).toISOString()}|${fx?.day ?? 'sem-cambio'}`,
    fx: fx ? { day: fx.day, spread, stale: fx.stale } : null,
    pieces: publicPieces,
  });
};
