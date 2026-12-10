/**
 * GET /api/admin/orders — Onda 2.6 (2026-12-09).
 *
 * Lista de pedidos do painel.
 *
 * Por que existe: a coluna "Pedido" da lista de pecas so aparece enquanto a
 * peca esta **reservada**. Quando a venda fecha, `confirmSale` limpa o
 * `order_id` da peca — e o pedido (com nome, e-mail e endereco do comprador)
 * saiava da tela. O atelie perdia justamente o que precisa para enviar a
 * peca. Aqui os pedidos ficam sempre visiveis.
 *
 * Somente leitura: estornar continua sendo uma acao explicita do atelie
 * (`POST /api/admin/refund`).
 */

import type { Env } from '../../_lib/env';
import { json } from '../../_lib/env';
import { requireAdmin } from '../../_lib/admin-auth';
import { listOrders, type OrderListRow } from '../../_lib/db';

/** Endereco do comprador, em linhas legiveis. Aceita os dois formatos. */
function addressLines(raw: string | null | undefined): string[] {
  if (!raw) return [];
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return [raw];
  }

  // A Stripe aninha o endereco em `address`; o formulario do Asaas grava flat.
  const inner = (data.address as Record<string, unknown> | undefined) ?? data;
  const pick = (...keys: string[]): string | null => {
    for (const key of keys) {
      const value = inner[key] ?? data[key];
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return null;
  };

  const nome = pick('name');
  const linha1 = pick('line1', 'address', 'logradouro');
  const linha2 = pick('line2');
  const bairro = pick('neighborhood', 'province', 'bairro');
  const cidade = pick('city');
  const uf = pick('state');
  const cep = pick('postal_code', 'postalCode', 'cep');
  const pais = pick('country');

  const linhas: string[] = [];
  if (nome) linhas.push(nome);
  if (linha1) linhas.push(linha1);
  if (linha2) linhas.push(linha2);
  if (bairro && bairro !== linha2) linhas.push(bairro);
  const local = [cidade, uf].filter(Boolean).join(' - ');
  if (local) linhas.push(local);
  if (cep) linhas.push(cep);
  if (pais) linhas.push(pais);
  return linhas;
}

function view(row: OrderListRow) {
  return {
    id: row.id,
    piece_id: row.piece_id,
    piece_title: row.piece_title,
    piece_type_label: row.piece_type_label,
    piece_status: row.piece_status,
    currency: row.currency,
    amount: row.amount,
    gateway: row.gateway,
    gateway_ref: row.gateway_ref,
    status: row.status,
    created_at: row.created_at,
    expires_at: row.expires_at,
    customer_name: row.customer_name,
    customer_email: row.customer_email,
    customer_phone: row.customer_phone,
    shipping_address: addressLines(row.shipping_address),
    billing_address: addressLines(row.billing_address),
    checkout_link: row.checkout_link,
    retorno: row.retorno,
  };
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const rows = await listOrders(env.DB, 100);
  return json({ orders: rows.map(view) });
};
