/**
 * Precos por moeda — Onda 1' (2026-12-09).
 *
 * O unico valor cadastrado e o preco em BRL. USD e EUR sao calculados aqui:
 *
 *     USD = BRL / (BRL por USD) * (1 + spread)
 *     EUR = BRL / (BRL por EUR) * (1 + spread)
 *
 * O cambio e fixado por dia (UTC): o primeiro acesso do dia busca a taxa e a
 * grava em `fx_rates`; ate o fim do dia todo mundo usa a mesma. Assim o preco
 * exibido e o preco cobrado nao divergem entre a vitrine e o checkout.
 *
 * Se a fonte falhar, vale a ultima taxa conhecida e a resposta marca
 * `stale: true` — o site pode avisar. Sem nenhuma taxa registrada, USD e EUR
 * ficam nulos e o site mostra apenas BRL.
 */

import type { Env } from './env';
import { getSetting } from './db';

export interface FxQuote {
  day: string;
  brlPerUsd: number;
  brlPerEur: number;
  source: string;
  fetchedAt: number;
  stale: boolean;
}

export interface Prices {
  brl: number;
  usd: number | null;
  eur: number | null;
}

interface FxRow {
  day: string;
  brl_per_usd: number;
  brl_per_eur: number;
  source: string;
  fetched_at: number;
}

const FX_COLUMNS = 'day, brl_per_usd, brl_per_eur, source, fetched_at';

export const DEFAULT_SPREAD = 0.05;
export const MAX_SPREAD = 0.5;

export function utcDay(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function toQuote(row: FxRow, stale: boolean): FxQuote {
  return {
    day: row.day,
    brlPerUsd: row.brl_per_usd,
    brlPerEur: row.brl_per_eur,
    source: row.source,
    fetchedAt: row.fetched_at,
    stale,
  };
}

/** Taxa do dia; busca na fonte quando ainda nao existe. */
export async function getDailyRates(db: D1Database, env: Env, nowMs: number): Promise<FxQuote | null> {
  const day = utcDay(nowMs);

  const cached = await db.prepare(`SELECT ${FX_COLUMNS} FROM fx_rates WHERE day = ?1`).bind(day).first<FxRow>();
  if (cached) return toQuote(cached, false);

  const url = env.FX_SOURCE_URL ?? 'https://api.exchangerate-api.com/v4/latest/USD';
  try {
    const res = await fetch(url, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const data = (await res.json()) as { rates?: Record<string, number> };
    const brl = data.rates?.BRL;
    const eur = data.rates?.EUR;
    if (!brl || !eur || brl <= 0 || eur <= 0) throw new Error('resposta sem BRL/EUR');

    // `INSERT OR IGNORE`: se duas requisicoes buscarem ao mesmo tempo, a
    // primeira taxa gravada vence e as duas leem o mesmo valor.
    await db
      .prepare('INSERT OR IGNORE INTO fx_rates (day, brl_per_usd, brl_per_eur, source, fetched_at) VALUES (?1, ?2, ?3, ?4, ?5)')
      .bind(day, brl, brl / eur, url, nowMs)
      .run();

    const stored = await db.prepare(`SELECT ${FX_COLUMNS} FROM fx_rates WHERE day = ?1`).bind(day).first<FxRow>();
    if (stored) return toQuote(stored, false);
  } catch {
    // Cai para a ultima taxa conhecida.
  }

  const last = await db.prepare(`SELECT ${FX_COLUMNS} FROM fx_rates ORDER BY day DESC LIMIT 1`).first<FxRow>();
  return last ? toQuote(last, true) : null;
}

/** Spread vigente (fracao, nao porcentagem). Fora da faixa valida usa o padrao. */
export async function getSpread(db: D1Database, env: Env): Promise<number> {
  const raw = await getSetting(db, 'fx_spread', env.DEFAULT_FX_SPREAD ?? String(DEFAULT_SPREAD));
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0 || value > MAX_SPREAD) return DEFAULT_SPREAD;
  return value;
}

export function parseSpread(raw: unknown): number | null {
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0 || value > MAX_SPREAD) return null;
  return value;
}

/** Converte o preco em centavos de BRL para as tres moedas, em centavos. */
export function computePrices(brlCents: number, fx: FxQuote | null, spread: number): Prices {
  if (!fx) return { brl: brlCents, usd: null, eur: null };
  const factor = 1 + spread;
  return {
    brl: brlCents,
    usd: Math.round((brlCents / fx.brlPerUsd) * factor),
    eur: Math.round((brlCents / fx.brlPerEur) * factor),
  };
}
