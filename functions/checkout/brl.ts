/**
 * /checkout/brl — Onda 3' (2026-12-09).
 *
 * Checkout em BRL pelo Asaas. Aqui a **Fatura hospedada do Asaas nao coleta
 * endereco**, entao os dados do comprador (nome, e-mail, CPF/CNPJ, telefone e
 * endereco) sao colhados no nosso formulario antes de criar a cobranca — e
 * depois enviados ao Asaas junto com o cliente.
 *
 * O valor cobrado e sempre o preco em BRL cadastrado no painel (sem spread):
 * nao ha cambio em BRL.
 *
 * GET  /checkout/brl?peca=042  -> formulario
 * POST /checkout/brl            -> cria cliente + Checkout e leva para a tela
 *
 * A reserva da peca acontece antes da cobranca (uma instrucao condicional no
 * D1). Se qualquer passo da Asaas falhar, a reserva e devolvida e nada fica
 * pendurado.
 */

import type { Env } from '../_lib/env';
import { PIECE_ID_RE, getPiece, insertOrder, markOrder, releaseReservation, reservePiece, setOrderDocument } from '../_lib/db';
import { createCheckoutSession, createCustomer, isValidCpfCnpj } from '../_lib/asaas';
import { normalizeLang } from '../_lib/lang';
import { SITE_BASE_CSS, SITE_HEADER_HTML, SITE_HEAD } from '../_lib/site-style';

const CSRF_COOKIE = 'ashar_csrf';

const STYLE = `
  ${SITE_BASE_CSS}
  body { min-height: 100vh; display: flex; flex-direction: column; }
  main { width: min(46rem, 100%); margin: 0 auto; padding: 0 1rem 4rem; }
  h1 { font-size: 1.7rem; margin: .6rem 0 .4rem; }
  .resumo { border: 1px solid var(--site-borda); background: var(--site-card); border-radius: 14px;
            padding: 1rem 1.2rem; margin: 1.2rem 0 1.8rem; }
  .resumo .peca { font-size: .95rem; color: var(--site-claro); }
  .resumo .valor { font-family: Cinzel, Georgia, serif; font-size: 1.5rem; color: var(--site-ouro); margin-top: .3rem; }
  form { border: 1px solid var(--site-borda); background: var(--site-card); border-radius: 14px; padding: 1.4rem; }
  fieldset { border: 0; margin: 0 0 1.4rem; padding: 0; }
  legend { font-size: .74rem; letter-spacing: .16em; text-transform: uppercase; color: var(--site-ouro); margin-bottom: .8rem; }
  .linha { display: grid; gap: .8rem; grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr)); }
  label { display: grid; gap: .3rem; font-size: .8rem; color: var(--site-salvia); margin-bottom: .8rem; }
  label > span { display: block; }
  label > span { display: block; }
  input { width: 100%; padding: .55rem .65rem; border-radius: 8px; border: 1px solid var(--site-borda);
          background: #0a1a11; color: var(--site-claro); font: inherit; }
  input:focus { outline: none; border-color: var(--site-ouro); }
  .obs { font-size: .8rem; color: var(--site-salvia); margin: .4rem 0 1rem; }
  .aviso { border: 1px solid var(--site-ouro); border-left-width: 3px; border-radius: 10px;
           background: rgba(201, 154, 91, .07); padding: .9rem 1.1rem; margin: 0 0 1.2rem; }
  .aviso p { margin: .35rem 0 0; font-size: .88rem; color: var(--site-salvia); }
  .aviso .aviso-titulo { margin: 0; color: var(--site-ouro); font-weight: 600; font-size: .92rem; }
  .erro { border-left: 3px solid #8a4438; padding: .8rem 1rem; background: #1d1615; border-radius: 0 8px 8px 0;
          color: #e8b9b0; font-size: .9rem; margin-bottom: 1.2rem; }
  button { width: 100%; padding: .85rem 1rem; border: 0; border-radius: 10px; background: var(--site-ouro); color: #0b1b11;
           font-weight: 600; font-size: .85rem; letter-spacing: .08em; text-transform: uppercase; cursor: pointer; }
  button:hover { background: var(--site-ouro-claro); }
  a.volta { display: inline-block; margin-top: 1.2rem; color: var(--site-ouro); font-size: .85rem; text-decoration: none; }
`;

function reais(centavos: number): string {
  return `R$ ${(centavos / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function somenteDigitos(valor: string): string {
  return valor.replace(/\D+/g, '');
}

function novoToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function compara(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

interface FormFields {
  name: string;
  email: string;
  cpfCnpj: string;
  phone: string;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  postalCode: string;
  city: string;
  state: string;
}

/**
 * Pais do comprador: **fixo em Brasil**.
 *
 * Este checkout e so para compra nacional (o BRL so aparece para o site em
 * portugues) e o campo nunca vai para o Asaas — o `createCustomer` envia
 * nome, e-mail, CPF/CNPJ, celular e endereco; o Asaas identifica o cliente
 * como brasileiro pelo CPF/CNPJ e completa cidade e estado pelo CEP. O valor
 * fica gravado no pedido para o atelie (e para o e-mail de confirmacao).
 */
const PAIS = 'BRA';

function leCampos(form: FormData): FormFields {
  const get = (nome: string): string => String(form.get(nome) ?? '').trim();
  return {
    name: get('name'),
    email: get('email'),
    cpfCnpj: somenteDigitos(get('cpf_cnpj')),
    phone: somenteDigitos(get('phone')),
    street: get('street'),
    number: get('number'),
    complement: get('complement'),
    neighborhood: get('neighborhood'),
    postalCode: somenteDigitos(get('postal_code')),
    city: get('city'),
    state: get('state').toUpperCase().slice(0, 2),
  };
}

function valida(c: FormFields): string | null {
  if (c.name.length < 3) return 'Informe seu nome completo.';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.email)) return 'Informe um e-mail válido.';
  if (!isValidCpfCnpj(c.cpfCnpj)) return 'CPF ou CNPJ inválido. Confira os dígitos.';
  if (c.phone.length < 10) return 'Informe um telefone com DDD.';
  if (!c.street || !c.number) return 'Informe o endereço (logradouro e número).';
  if (c.postalCode.length !== 8) return 'Informe o CEP com 8 dígitos.';
  // Cidade e estado sao opcionais: o Asaas completa os dois pelo CEP.
  return null;
}

function pagina(
  pecaId: string,
  tituloPeca: string,
  valorCentavos: number,
  csrfToken: string,
  lang: string,
  erro?: string,
  valores?: Partial<FormFields>,
): string {
  const v = valores ?? {};
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Finalizar compra — Ashar Flutes</title>
${SITE_HEAD}
<style>${STYLE}</style>
</head>
<body>
${SITE_HEADER_HTML}
<main>
  <span class="marca">Ashar Flutes · Atelier</span>
  <h1>Finalizar compra</h1>
  <div class="resumo">
    <div class="peca">Opus #${pecaId} — ${tituloPeca}</div>
    <div class="valor">${reais(valorCentavos)}</div>
    <div class="obs">Peça única: a reserva vale enquanto o pagamento não for concluído ou cancelado.</div>
  </div>

  <div class="aviso">
    <p class="aviso-titulo">Pagamento em reais (BRL) — somente para pagamentos e envios no Brasil.</p>
    <p>Ao continuar, você vai para a <strong>página de pagamento segura</strong>, onde o cartão ou o Pix
      são processados. Aqui pedimos apenas os seus dados e o endereço de entrega —
      <strong>nenhum dado de cartão é pedido nesta página</strong>.</p>
  </div>

  ${erro ? `<div class="erro">${erro}</div>` : ''}
  <form method="post" action="/checkout/brl">
    <input type="hidden" name="piece_id" value="${pecaId}">
    <input type="hidden" name="csrf" value="${csrfToken}">
    <input type="hidden" name="lang" value="${lang}">
    <fieldset>
      <legend>Seus dados</legend>
      <div class="linha">
        <label>Nome completo
          <input name="name" required value="${v.name ?? ''}">
        </label>
        <label>E-mail
          <input name="email" type="email" required value="${v.email ?? ''}">
        </label>
        <label>CPF ou CNPJ
          <input name="cpf_cnpj" inputmode="numeric" required value="${v.cpfCnpj ?? ''}">
        </label>
        <label><span>Telefone (com DDD, <strong>sem o código do país</strong>)</span>
          <input name="phone" inputmode="tel" required value="${v.phone ?? ''}" placeholder="11999999999">
        </label>
      </div>
    </fieldset>
    <fieldset>
      <legend>Endereço de entrega</legend>
      <div class="linha">
        <label>Logradouro
          <input name="street" required value="${v.street ?? ''}">
        </label>
        <label>Número
          <input name="number" required value="${v.number ?? ''}">
        </label>
        <label>Complemento
          <input name="complement" value="${v.complement ?? ''}">
        </label>
        <label>Bairro
          <input name="neighborhood" required value="${v.neighborhood ?? ''}">
        </label>
        <label>CEP
          <input name="postal_code" inputmode="numeric" required value="${v.postalCode ?? ''}" placeholder="01001000">
        </label>
        <label>Cidade
          <input name="city" value="${v.city ?? ''}">
        </label>
        <label>Estado (UF)
          <input name="state" maxlength="2" value="${v.state ?? ''}">
        </label>
      </div>
      <p class="obs">Precisamos do CEP para completar a cidade e o estado. O número do endereço vai em campo
        separado, e o endereço de entrega pode ser diferente do endereço de cobrança do cartão.</p>
    </fieldset>
    <button type="submit">Ir para o pagamento seguro</button>
  </form>
  <a class="volta" href="/">← Voltar à coleção</a>
</main>
</body>
</html>`;
}

const HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'no-store',
  'x-robots-tag': 'noindex, nofollow',
  'referrer-policy': 'no-referrer',
};

function erro(mensagem: string, status: number): Response {
  return new Response(pagina('', '', 0, '', 'en', mensagem), { status, headers: HEADERS });
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const pieceId = (url.searchParams.get('peca') ?? '').trim();
  const lang = normalizeLang(url.searchParams.get('lang'));

  if (!PIECE_ID_RE.test(pieceId)) return erro('Peça não informada.', 400);
  if (lang !== 'pt') return erro('A compra em reais é só para o Brasil.', 400);

  const piece = await getPiece(env.DB, pieceId);
  if (!piece) return erro('Peça não encontrada no acervo.', 404);
  if (piece.status !== 'available') {
    return erro('Esta peça já não está disponível. Escolha outra na coleção.', 409);
  }

  const token = novoToken();
  return new Response(pagina(piece.id, piece.title_pt, piece.price_brl, token, lang), {
    status: 200,
    headers: {
      ...HEADERS,
      'set-cookie': `${CSRF_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=1800`,
    },
  });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const form = await request.formData();
  const pieceId = String(form.get('piece_id') ?? '').trim();
  const lang = normalizeLang(form.get('lang'));
  const tokenEnviado = String(form.get('csrf') ?? '');
  const tokenCookie = (request.headers.get('cookie') ?? '')
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${CSRF_COOKIE}=`))
    ?.slice(CSRF_COOKIE.length + 1) ?? '';

  if (!tokenEnviado || !tokenCookie || !compara(tokenEnviado, tokenCookie)) {
    return erro('Sessão do formulário expirada. Volte ao site e tente de novo.', 403);
  }

  if (!PIECE_ID_RE.test(pieceId)) return erro('Peça não informada.', 400);
  if (lang !== 'pt') return erro('A compra em reais é só para o Brasil.', 400);

  const piece = await getPiece(env.DB, pieceId);
  if (!piece) return erro('Peça não encontrada no acervo.', 404);
  if (piece.status !== 'available') {
    return erro('Esta peça acabou de ser reservada por outro comprador.', 409);
  }

  const campos = leCampos(form);
  const problema = valida(campos);
  if (problema) {
    const token = novoToken();
    return new Response(pagina(piece.id, piece.title_pt, piece.price_brl, token, lang, problema, campos), {
      status: 400,
      headers: {
        ...HEADERS,
        'set-cookie': `${CSRF_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=1800`,
      },
    });
  }

  if (!env.ASAAS_ACCESS_TOKEN) {
    return erro('O pagamento em reais ainda não está disponível. Fale com o ateliê.', 503);
  }

  const orderId = `ASHAR-${piece.id}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

  // Restricoes do checkout, travadas na API do Asaas:
  //   - formas de pagamento: apenas PIX e CREDIT_CARD (o enum nao tem boleto);
  //   - parcelas: no maximo `maxParcelas` (a API aceita de 1 a 21).
  const maxParcelas = Math.min(21, Math.max(1, Number(env.ASAAS_MAX_INSTALLMENTS ?? '10')));
  const minutosCheckout = Math.min(1440, Math.max(10, Number(env.ASAAS_CHECKOUT_MINUTES ?? '1440')));
  // A API do Asaas so aceita `PIX` e `CREDIT_CARD` — boleto nao entra na lista.
  // Por padrao, os dois; o Pix exige uma chave Pix cadastrada na conta.
  const formasPagamento = String(env.ASAAS_BILLING_TYPES ?? 'PIX,CREDIT_CARD')
    .split(',')
    .map((v) => v.trim().toUpperCase())
    .filter((v) => v === 'PIX' || v === 'CREDIT_CARD');
  if (formasPagamento.length === 0) formasPagamento.push('CREDIT_CARD');

  // A peca fica reservada enquanto o Checkout estiver valido, mais 2 horas de
  // folga para o webhook chegar.
  const expiresAt = Date.now() + ((minutosCheckout + 120) * 60 * 1000);

  const reservado = await reservePiece(env.DB, piece.id, orderId, expiresAt, Date.now());
  if (!reservado) {
    return erro('Esta peça acabou de ser reservada por outro comprador.', 409);
  }

  await insertOrder(env.DB, {
    id: orderId,
    pieceId: piece.id,
    currency: 'brl',
    amount: piece.price_brl,
    // Venda nacional: o valor cobrado ja e' o preco base (BRL nao tem spread).
    amountBaseBrl: piece.price_brl,
    gateway: 'asaas',
    expiresAt,
    now: Date.now(),
    lang,
  });

  const cliente = await createCustomer(env, {
    name: campos.name,
    email: campos.email,
    cpfCnpj: campos.cpfCnpj,
    mobilePhone: campos.phone,
    street: campos.street,
    number: campos.number,
    complement: campos.complement,
    neighborhood: campos.neighborhood,
    postalCode: campos.postalCode,
  });

  if (!cliente.ok || !cliente.id) {
    await releaseReservation(env.DB, piece.id, orderId, Date.now());
    console.error('[asaas] createCustomer falhou:', cliente.error);
    return erro('Não conseguimos registrar seus dados no sistema de pagamentos. Tente novamente.', 502);
  }

  const origin = new URL(request.url).origin;
  const checkout = await createCheckoutSession(env, {
    customerId: cliente.id,
    externalReference: orderId,
    itemName: `Flauta Ashar Opus #${piece.id}`,
    itemDescription: [piece.type_label, piece.length, piece.tuning].filter(Boolean).join(' · '),
    itemValue: piece.price_brl / 100,
    maxInstallmentCount: maxParcelas,
    minutesToExpire: minutosCheckout,
    billingTypes: formasPagamento,
    successUrl: `${origin}/pedido?order=${encodeURIComponent(orderId)}`,
    cancelUrl: `${origin}/pedido?order=${encodeURIComponent(orderId)}&cancelado=1`,
    expiredUrl: `${origin}/pedido?order=${encodeURIComponent(orderId)}&cancelado=1`,
  });

  if (!checkout.ok || !checkout.checkout) {
    await releaseReservation(env.DB, piece.id, orderId, Date.now());
    await markOrder(env.DB, orderId, 'expired');
    console.error('[asaas] createCheckout falhou:', checkout.error);
    return erro('Não conseguimos gerar a tela de pagamento. Tente novamente em instantes.', 502);
  }

  await env.DB.prepare(
    'UPDATE orders SET gateway_ref = ?2, checkout_link = ?3, retorno = ?4 WHERE id = ?1',
  )
    .bind(orderId, checkout.checkout.id, checkout.checkout.link, checkout.checkout.semRetorno ? 'sem' : 'auto')
    .run();
  // O CPF/CNPJ e' do contato do Bling (e da nota): fica no pedido, nao so no Asaas.
  await setOrderDocument(env.DB, orderId, campos.cpfCnpj);

  await env.DB.prepare(
    'UPDATE orders SET customer_email = ?2, customer_name = ?3, customer_phone = ?4, shipping_address = ?5 WHERE id = ?1',
  )
    .bind(
      orderId,
      campos.email,
      campos.name,
      campos.phone,
      JSON.stringify({
        name: campos.name,
        line1: `${campos.street}, ${campos.number}`,
        line2: campos.complement,
        neighborhood: campos.neighborhood,
        postal_code: campos.postalCode,
        city: campos.city,
        state: campos.state,
        country: PAIS,
      }),
    )
    .run();

  return new Response(null, {
    status: 303,
    headers: { ...HEADERS, location: checkout.checkout.link },
  });
};
