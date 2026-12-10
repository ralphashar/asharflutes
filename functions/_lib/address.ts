/**
 * Endereco do comprador, em linhas legiveis — Onda 2.6 (2026-12-09).
 *
 * Fica em `_lib/` porque dois lugares precisam do mesmo formato: o painel
 * (`/api/admin/orders`) e o aviso de venda por e-mail.
 *
 * Aceita os dois formatos que gravamos:
 *   - Stripe: `{ name, address: { line1, line2, city, state, postal_code, country } }`
 *   - Asaas (nosso formulario): `{ name, line1, line2, neighborhood, postal_code, city, state, country }`
 */

export function addressLines(raw: string | null | undefined): string[] {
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
