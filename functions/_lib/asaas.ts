/**
 * Cliente do Asaas (API v3) — Onda 3' (2026-12-09).
 *
 * Mesmo contrato do plugin `canto-assinaturas` (que ja conversa com o Asaas em
 * producao): header `access_token`, base `https://api-sandbox.asaas.com/v3` no
 * sandbox e `https://api.asaas.com/v3` em producao.
 *
 * Decisao de negocio: o checkout em BRL usa a **Fatura hospedada**
 * (`billingType: UNDEFINED`), onde o comprador escolhe entre Pix, boleto e
 * cartao parcelado. Nenhum dado de cartao passa pela nossa infraestrutura.
 */

export interface AsaasEnv {
  /** Chave da API (secret do Pages). */
  ASAAS_ACCESS_TOKEN?: string;
  /** Token do endpoint de webhook (secret do Pages). */
  ASAAS_WEBHOOK_TOKEN?: string;
  /** 'sandbox' (padrao) ou 'production'. */
  ASAAS_ENVIRONMENT?: string;
}

const SANDBOX_URL = 'https://api-sandbox.asaas.com/v3';
const PRODUCTION_URL = 'https://api.asaas.com/v3';

export function asaasBaseUrl(env: AsaasEnv): string {
  return (env.ASAAS_ENVIRONMENT ?? 'sandbox').toLowerCase() === 'production'
    ? PRODUCTION_URL
    : SANDBOX_URL;
}

interface AsaasResult {
  ok: boolean;
  status: number;
  data: Record<string, unknown>;
  error: string;
}

async function request(
  env: AsaasEnv,
  method: 'GET' | 'POST' | 'DELETE',
  endpoint: string,
  payload?: Record<string, unknown>,
): Promise<AsaasResult> {
  const token = env.ASAAS_ACCESS_TOKEN;
  if (!token) {
    return { ok: false, status: 0, data: {}, error: 'Asaas nao configurado' };
  }

  try {
    const res = await fetch(`${asaasBaseUrl(env)}${endpoint}`, {
      method,
      headers: {
        access_token: token,
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: payload ? JSON.stringify(payload) : undefined,
    });

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      // O Asaas devolve `{ errors: [{ code, description }] }`.
      const errors = Array.isArray(data.errors) ? (data.errors as Record<string, unknown>[]) : [];
      const first = errors[0] ?? {};
      const code = typeof first.code === 'string' ? first.code : '';
      const description = typeof first.description === 'string' ? first.description : '';
      const message =
        description || (typeof data.message === 'string' ? data.message : `HTTP ${res.status}`);
      return { ok: false, status: res.status, data, error: code ? `${code}: ${message}` : message };
    }
    return { ok: true, status: res.status, data, error: '' };
  } catch (error) {
    return { ok: false, status: 0, data: {}, error: String(error).slice(0, 200) };
  }
}

/* ------------------------------------------------------------------ */
/* Cliente                                                            */
/* ------------------------------------------------------------------ */

export interface AsaasCustomerInput {
  name: string;
  email: string;
  cpfCnpj: string;
  /** Celular **sem** o codigo do pais (ex.: 11999999999). */
  mobilePhone: string;
  /** Logradouro. */
  street?: string;
  /** Numero do endereco — campo separado do logradouro. */
  number?: string;
  complement?: string;
  /** Bairro. */
  neighborhood?: string;
  /** CEP. O Asaas usa o CEP para completar cidade e estado. */
  postalCode?: string;
}

export interface AsaasCustomer {
  id: string;
}

export async function createCustomer(
  env: AsaasEnv,
  data: AsaasCustomerInput,
): Promise<{ ok: boolean; id?: string; error?: string }> {
  // Campos do cliente sao "flat" na API do Asaas: `address` e o logradouro,
  // `addressNumber` o numero, `province` o bairro e `postalCode` o CEP.
  // Com o CEP informado, o Asaas completa cidade e estado.
  const payload: Record<string, unknown> = {
    name: data.name,
    email: data.email,
    cpfCnpj: data.cpfCnpj,
    mobilePhone: data.mobilePhone,
  };
  if (data.street) payload.address = data.street;
  if (data.number) payload.addressNumber = data.number;
  if (data.complement) payload.complement = data.complement;
  if (data.neighborhood) payload.province = data.neighborhood;
  if (data.postalCode) payload.postalCode = data.postalCode;

  const res = await request(env, 'POST', '/customers', payload);
  if (!res.ok) return { ok: false, error: res.error };
  const id = typeof res.data.id === 'string' ? res.data.id : undefined;
  if (!id) return { ok: false, error: 'Asaas nao devolveu o id do cliente' };
  return { ok: true, id };
}

/* ------------------------------------------------------------------ */
/* Cobranca (Fatura hospedada)                                         */
/* ------------------------------------------------------------------ */

export interface AsaasPaymentInput {
  customerId: string;
  /** Valor total em reais (o que o comprador paga). */
  value: number;
  dueDate: string;
  externalReference: string;
  description: string;
  /** Numero maximo de parcelas oferecidas na Fatura (1..12). */
  installmentCount: number;
  successUrl: string;
}

export interface AsaasPayment {
  id: string;
  invoiceUrl: string | null;
  bankSlipUrl: string | null;
}

export async function createInvoice(
  env: AsaasEnv,
  input: AsaasPaymentInput,
): Promise<{ ok: boolean; payment?: AsaasPayment; error?: string; semCallback?: boolean }> {
  const payload: Record<string, unknown> = {
    customer: input.customerId,
    // UNDEFINED = Fatura hospedada: o comprador escolhe Pix, boleto ou cartao.
    billingType: 'UNDEFINED',
    value: input.value,
    dueDate: input.dueDate,
    externalReference: input.externalReference,
    description: input.description,
    // O boleto continua pagavel por 2 dias apos o vencimento, dentro da
    // janela de reserva da peca.
    daysAfterDueDateToRegistrationCancellation: 2,
  };
  if (input.installmentCount > 1) {
    // Parcelado: `installmentCount` + APENAS um entre `installmentValue` e
    // `totalValue`. Com `totalValue`, o Asaas calcula as parcelas e joga a
    // diferenca de arredondamento na ultima.
    payload.installmentCount = input.installmentCount;
    payload.totalValue = input.value;
  }

  // `callback` so aceita successUrl e autoRedirect (documentacao da API). O
  // Asaas exige que o dominio da successUrl esteja cadastrado na conta; se
  // nao estiver, a criacao e recusada — nesse caso criamos a Fatura sem o
  // retorno automatico (o comprador volta pelo link da Fatura).
  const comCallback: Record<string, unknown> = {
    successUrl: input.successUrl,
    autoRedirect: true,
  };

  let res = await request(env, 'POST', '/payments', { ...payload, callback: comCallback });
  let semCallback = false;

  if (!res.ok && /dom[ií]nio/i.test(res.error)) {
    console.error('[asaas] dominio da successUrl nao cadastrado; criando a Fatura sem callback');
    res = await request(env, 'POST', '/payments', payload);
    semCallback = true;
  }

  if (!res.ok) return { ok: false, error: res.error };

  const id = typeof res.data.id === 'string' ? res.data.id : undefined;
  if (!id) return { ok: false, error: 'Asaas nao devolveu o id da cobranca' };

  return {
    ok: true,
    semCallback,
    payment: {
      id,
      invoiceUrl: typeof res.data.invoiceUrl === 'string' ? res.data.invoiceUrl : null,
      bankSlipUrl: typeof res.data.bankSlipUrl === 'string' ? res.data.bankSlipUrl : null,
    },
  };
}

/** Cancela (exclui) a cobranca — usado para devolver a peca quando o prazo vence. */
export async function cancelPayment(env: AsaasEnv, paymentId: string): Promise<boolean> {
  const res = await request(env, 'DELETE', `/payments/${encodeURIComponent(paymentId)}`);
  return res.ok;
}

export async function getPaymentStatus(
  env: AsaasEnv,
  paymentId: string,
): Promise<{ status: string; paid: boolean } | null> {
  const res = await request(env, 'GET', `/payments/${encodeURIComponent(paymentId)}`);
  if (!res.ok) return null;
  const status = typeof res.data.status === 'string' ? res.data.status.toUpperCase() : '';
  return { status, paid: status === 'CONFIRMED' || status === 'RECEIVED' };
}

/**
 * Confirma o pagamento de uma cobranca no **sandbox** (simulacao).
 *
 * No sandbox as cobrancas nao compensam sozinhas: e preciso confirmar o
 * recebimento manualmente. A propria Asaas oferece este endpoint
 * (`POST /v3/sandbox/payment/{id}/confirm`), que nao existe em producao.
 */
export async function confirmSandboxPayment(
  env: AsaasEnv,
  paymentId: string,
): Promise<{ ok: boolean; status?: string; error?: string }> {
  if ((env.ASAAS_ENVIRONMENT ?? 'sandbox').toLowerCase() !== 'sandbox') {
    return { ok: false, error: 'confirmacao de pagamento so existe no sandbox' };
  }
  const res = await request(env, 'POST', `/sandbox/payment/${encodeURIComponent(paymentId)}/confirm`);
  if (!res.ok) return { ok: false, error: res.error };
  const status = typeof res.data.status === 'string' ? res.data.status : undefined;
  return { ok: true, status };
}

/**
 * Aprova a conta no sandbox (simulacao; nao existe em producao).
 *
 * Sem isso, o Asaas recusa a criacao de chave Pix: *"A sua conta ainda nao esta
 * totalmente aprovada para utilizar o Pix"*. A aprovacao e automatica no sandbox
 * (POST /v3/sandbox/myAccount/approve).
 */
export async function approveSandboxAccount(
  env: AsaasEnv,
): Promise<{ ok: boolean; status?: string; error?: string }> {
  if ((env.ASAAS_ENVIRONMENT ?? 'sandbox').toLowerCase() !== 'sandbox') {
    return { ok: false, error: 'aprovacao de conta so existe no sandbox' };
  }
  const res = await request(env, 'POST', '/sandbox/myAccount/approve');
  if (!res.ok) return { ok: false, error: res.error };
  const general = (res.data.general ?? {}) as Record<string, unknown>;
  const status = typeof general.status === 'string' ? general.status : undefined;
  return { ok: true, status };
}

/**
 * Dados comerciais da conta (nome, documento, limites).
 *
 * O nome e o dado que decide se o Pix e liberado: a documentacao do Asaas
 * avisa que "nomes com numeros ou caracteres especiais podem impedir a
 * aprovacao automatica e afetar a disponibilidade de recursos como o Pix".
 */
export async function getCommercialInfo(
  env: AsaasEnv,
): Promise<{
  ok: boolean;
  nome?: string;
  companyName?: string;
  status?: string;
  nomesDisponiveis?: string[];
  motivoRecusa?: string;
  site?: string;
  campos?: string[];
  error?: string;
}> {
  const res = await request(env, 'GET', '/myAccount/commercialInfo');
  if (!res.ok) return { ok: false, error: res.error };
  return {
    ok: true,
    nome: typeof res.data.name === 'string' ? res.data.name : undefined,
    companyName: typeof res.data.companyName === 'string' ? res.data.companyName : undefined,
    status: typeof res.data.status === 'string' ? res.data.status : undefined,
    nomesDisponiveis: Array.isArray(res.data.availableCompanyNames)
      ? (res.data.availableCompanyNames as string[])
      : undefined,
    motivoRecusa: typeof res.data.denialReason === 'string' ? res.data.denialReason : undefined,
    site: typeof res.data.site === 'string' ? res.data.site : undefined,
    campos: Object.keys(res.data),
  };
}

/**
 * Atualiza os dados comerciais da conta (POST /v3/myAccount/commercialInfo/).
 *
 * A API substitui os dados: campos omitidos podem virar `null`. Por isso o
 * payload e montado a partir do que ja esta cadastrado, trocando apenas o
 * que interessa. `incomeValue` e obrigatorio.
 *
 * Para conta PJ, `companyName` precisa ser um dos valores de
 * `availableCompanyNames` — no sandbox, isso exclui nomes inventados com
 * pontuacao (que reprovam a aprovacao e travam o Pix).
 */
export async function updateCommercialInfo(
  env: AsaasEnv,
  novoCompanyName?: string,
): Promise<{ ok: boolean; antes?: string; depois?: string; error?: string }> {
  const atual = await request(env, 'GET', '/myAccount/commercialInfo');
  if (!atual.ok) return { ok: false, error: atual.error };

  const corpo: Record<string, unknown> = { ...atual.data };

  // Campos que existem na leitura e nao entram no pedido.
  for (const campo of [
    'status',
    'tradingName',
    'availableCompanyNames',
    'denialReason',
    'commercialInfoExpiration',
    'site',
  ]) {
    delete corpo[campo];
  }

  // A cidade volta como id numerico.
  const city = corpo.city as { id?: number } | number | undefined;
  if (city && typeof city === 'object') corpo.city = city.id;

  const antes = typeof atual.data.companyName === 'string' ? atual.data.companyName : undefined;
  if (novoCompanyName) corpo.companyName = novoCompanyName;
  if (corpo.incomeValue === undefined || corpo.incomeValue === null) corpo.incomeValue = 100000;

  const res = await request(env, 'POST', '/myAccount/commercialInfo/', corpo);
  if (!res.ok) return { ok: false, error: res.error, antes };

  const depois = typeof res.data.companyName === 'string' ? res.data.companyName : undefined;
  return { ok: true, antes, depois };
}

/** Situacao cadastral da conta (comercial, banco, documentacao, geral). */
export async function getAccountStatus(
  env: AsaasEnv,
): Promise<{ ok: boolean; status?: Record<string, string>; error?: string }> {  const res = await request(env, 'GET', '/myAccount/status');
  if (!res.ok) return { ok: false, error: res.error };
  const status: Record<string, string> = {};
  for (const campo of ['commercialInfo', 'bankAccountInfo', 'documentation', 'general']) {
    const bloco = res.data[campo] as Record<string, unknown> | undefined;
    status[campo] = typeof bloco?.status === 'string' ? bloco.status : 'desconhecido';
  }
  return { ok: true, status };
}

/* ------------------------------------------------------------------ */
/* Chave Pix                                                           */
/* ------------------------------------------------------------------ */

/**
 * Cria uma chave Pix aleatoria (EVP) na conta.
 *
 * Sem chave Pix cadastrada, o Asaas recusa a criacao de cobrancas de Pix
 * ("Para gerar cobrancas com Pix e necessario criar uma chave Pix no Asaas").
 * O tipo aceito pela API e apenas `EVP` (chave aleatoria); os demais tipos
 * (CPF/CNPJ/e-mail/telefone) sao cadastrados no painel.
 */
export async function createPixKey(
  env: AsaasEnv,
  type = 'EVP',
): Promise<{ ok: boolean; key?: { id: string; key: string; status: string }; error?: string }> {
  const res = await request(env, 'POST', '/pix/addressKeys', { type });
  if (!res.ok) return { ok: false, error: res.error };
  const id = typeof res.data.id === 'string' ? res.data.id : undefined;
  const key = typeof res.data.key === 'string' ? res.data.key : undefined;
  if (!id || !key) return { ok: false, error: 'Asaas nao devolveu a chave Pix' };
  return {
    ok: true,
    key: { id, key, status: typeof res.data.status === 'string' ? res.data.status : '' },
  };
}

/** Lista as chaves Pix cadastradas na conta. */
export async function listPixKeys(
  env: AsaasEnv,
): Promise<{ ok: boolean; keys?: { id: string; key: string; status: string; type: string }[]; error?: string }> {
  const res = await request(env, 'GET', '/pix/addressKeys');
  if (!res.ok) return { ok: false, error: res.error };
  const lista = Array.isArray(res.data.pixKeys) ? (res.data.pixKeys as Record<string, unknown>[]) : [];
  return {
    ok: true,
    keys: lista.map((k) => ({
      id: String(k.id ?? ''),
      key: String(k.key ?? ''),
      status: String(k.status ?? ''),
      type: String(k.type ?? ''),
    })),
  };
}

/* ------------------------------------------------------------------ */
/* Checkout (tela de pagamento hospedada)                              */
/* ------------------------------------------------------------------ */

/**
 * PNG 1x1 transparente, em base64.
 *
 * O item do Checkout exige `imageBase64`. As pecas ainda nao tem foto (a
 * vitrine mostra video), entao usamos uma imagem neutra em vez de inventar
 * uma. Quando houver foto da peca, e so trocar esta constante pelo base64
 * da imagem real.
 */
const IMAGEM_NEUTRA_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

export interface AsaasCheckoutInput {
  customerId: string;
  externalReference: string;
  itemName: string;
  itemDescription: string;
  /** Valor do item em reais. */
  itemValue: number;
  /** Parcelas maxima oferecidas ao comprador. */
  maxInstallmentCount: number;
  /** Minutos ate o Checkout expirar. */
  minutesToExpire: number;
  successUrl: string;
  cancelUrl: string;
  expiredUrl: string;
  /** Formas de pagamento liberadas (apenas `PIX` e `CREDIT_CARD`). */
  billingTypes: string[];
}

export interface AsaasCheckout {
  id: string;
  link: string;
  /** `true` quando o retorno automatico ficou de fora (dominio nao cadastrado). */
  semRetorno: boolean;
}

/**
 * Cria o Checkout hospedado do Asaas — a tela onde o comprador paga.
 *
 * Restricoes travadas **na API**, e nao na configuracao da conta:
 *   - `billingTypes`: apenas `PIX` e `CREDIT_CARD` (o enum nao tem boleto,
 *     portanto a Fatura nao pode oferecer boleto);
 *   - `chargeTypes`: `DETACHED` (a vista) e `INSTALLMENT` (parcelado);
 *   - `installment.maxInstallmentCount`: teto de parcelas.
 */
export async function createCheckoutSession(
  env: AsaasEnv,
  input: AsaasCheckoutInput,
): Promise<{ ok: boolean; checkout?: AsaasCheckout; error?: string }> {
  const payload: Record<string, unknown> = {
    billingTypes: input.billingTypes,
    chargeTypes: ['DETACHED', 'INSTALLMENT'],
    installment: { maxInstallmentCount: input.maxInstallmentCount },
    customer: input.customerId,
    externalReference: input.externalReference,
    items: [
      {
        name: input.itemName,
        description: input.itemDescription,
        quantity: 1,
        value: input.itemValue,
        imageBase64: IMAGEM_NEUTRA_BASE64,
      },
    ],
    minutesToExpire: input.minutesToExpire,
  };

  const callback = {
    successUrl: input.successUrl,
    cancelUrl: input.cancelUrl,
    expiredUrl: input.expiredUrl,
  };

  let res = await request(env, 'POST', '/checkouts', { ...payload, callback });
  let semRetorno = false;

  if (!res.ok && /dom[ií]nio/i.test(res.error)) {
    // O dominio da callback nao esta cadastrado na conta: criamos o Checkout
    // sem o retorno automatico em vez de falhar a venda.
    console.error('[asaas] dominio da callback nao cadastrado; criando o Checkout sem callback');
    res = await request(env, 'POST', '/checkouts', payload);
    semRetorno = true;
  }

  if (!res.ok) return { ok: false, error: res.error };

  const id = typeof res.data.id === 'string' ? res.data.id : undefined;
  const link = typeof res.data.link === 'string' ? res.data.link : undefined;
  if (!id || !link) return { ok: false, error: 'Asaas nao devolveu o link do Checkout' };

  return { ok: true, checkout: { id, link, semRetorno } };
}

/** Cancela o Checkout (o comprador abandonou a tela). */
export async function cancelCheckout(env: AsaasEnv, checkoutId: string): Promise<boolean> {
  const res = await request(env, 'DELETE', `/checkouts/${encodeURIComponent(checkoutId)}`);
  return res.ok;
}

/** Estorno total da cobranca. */
export async function refundPayment(env: AsaasEnv, paymentId: string): Promise<boolean> {
  const res = await request(env, 'POST', `/payments/${encodeURIComponent(paymentId)}/refund`);
  return res.ok;
}

/* ------------------------------------------------------------------ */
/* Validacao de documento                                              */
/* ------------------------------------------------------------------ */

function somenteDigitos(valor: string): string {
  return valor.replace(/\D+/g, '');
}

/** CPF: 11 digitos com dois digitos verificadores. */
export function isValidCpf(valor: string): boolean {
  const digits = somenteDigitos(valor);
  if (digits.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;

  for (let t = 9; t < 11; t += 1) {
    let sum = 0;
    for (let c = 0; c < t; c += 1) {
      sum += Number(digits[c]) * (t + 1 - c);
    }
    const resto = ((10 * sum) % 11) % 10;
    if (Number(digits[t]) !== resto) return false;
  }
  return true;
}

/** CNPJ: 14 digitos com dois digitos verificadores. */
export function isValidCnpj(valor: string): boolean {
  const digits = somenteDigitos(valor);
  if (digits.length !== 14) return false;
  if (/^(\d)\1{13}$/.test(digits)) return false;

  const calc = (length: number): number => {
    const pesos =
      length === 12
        ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
        : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let sum = 0;
    for (let i = 0; i < length; i += 1) {
      sum += Number(digits[i]) * pesos[i];
    }
    const resto = sum % 11;
    return resto < 2 ? 0 : 11 - resto;
  };

  return Number(digits[12]) === calc(12) && Number(digits[13]) === calc(13);
}

/** Aceita CPF ou CNPJ valido. */
export function isValidCpfCnpj(valor: string): boolean {
  const digits = somenteDigitos(valor);
  if (digits.length === 11) return isValidCpf(digits);
  if (digits.length === 14) return isValidCnpj(digits);
  return false;
}
