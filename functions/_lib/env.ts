/**
 * Contrato de ambiente compartilhado pelas Functions.
 *
 * Segredos (nunca em `vars`, nunca no repositorio):
 *   HOMOLOGACAO_KEY     — chave do portao de homologacao
 *   ADMIN_KEY           — chave do painel admin
 *   R2_ACCESS_KEY_ID    — credencial da API do R2 (upload por URL pre-assinada)
 *   R2_SECRET_ACCESS_KEY
 */

export interface Env {
  /** 'off' desliga o portao de homologacao. */
  ACCESS_GATE?: string;
  HOMOLOGACAO_KEY?: string;
  /** Chave do painel admin — secret do Pages. */
  ADMIN_KEY?: string;
  /** Credenciais da API S3 do R2, usadas so para gerar URL de upload. */
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;

  /** Stripe — Onda 2'. Segredos do Pages, nunca no repositorio. */
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  /** 'off' desliga o checkout (rollback). Qualquer outro valor liga. */
  CHECKOUT_STRIPE?: string;

  /** Asaas — Onda 3'. Segredos do Pages, nunca no repositorio. */
  ASAAS_ACCESS_TOKEN?: string;
  ASAAS_WEBHOOK_TOKEN?: string;
  /** 'sandbox' (padrao) ou 'production'. */
  ASAAS_ENVIRONMENT?: string;
  /** Parcelas maxima oferecidas no Checkout do Asaas. */
  ASAAS_MAX_INSTALLMENTS?: string;
  /** Formas de pagamento do Checkout: `PIX,CREDIT_CARD`. */
  ASAAS_BILLING_TYPES?: string;
  /** Minutos ate o Checkout do Asaas expirar. */
  ASAAS_CHECKOUT_MINUTES?: string;
  /** 'off' desliga o checkout em BRL (rollback). */
  CHECKOUT_ASAAS?: string;

  /** Aviso de venda por e-mail — Onda 2.7 (Cloudflare Email Sending). */
  /** Token da conta com a permissao "Email Sending: Edit" — secret do Pages. */
  EMAIL_SENDING_TOKEN?: string;
  /** 'off' desliga o aviso (padrao: desligado ate o dominio estar onboarded). */
  EMAIL_SENDING_ENABLED?: string;
  /** Remetente: precisa pertencer a um dominio onboarded em Email Sending. */
  EMAIL_FROM?: string;
  /** Destinatario do aviso. */
  EMAIL_TO?: string;
  /** Respostas do aviso vao para ca (o remetente nao tem caixa postal). */
  EMAIL_REPLY_TO?: string;
  /** Endpoint de envio — padrao: a REST API do Email Sending. Teste local. */
  EMAIL_SENDING_API_URL?: string;

  /** Banco de pecas, pedidos, configuracoes e cambio do dia. */
  DB: D1Database;  /** Bucket de videos. */
  VIDEOS: R2Bucket;
  /** Workers AI (traducao das descricoes). */
  AI: Ai;

  /** Bling — aplicativo privado (Onda 4.1). Segredos do Pages, nunca no repo. */
  BLING_CLIENT_ID?: string;
  BLING_CLIENT_SECRET?: string;

  CLOUDFLARE_ACCOUNT_ID?: string;
  R2_BUCKET_NAME?: string;
  FX_SOURCE_URL?: string;
  DEFAULT_FX_SPREAD?: string;
}

/** Resposta JSON com os cabecalhos padrao das APIs. */
export function json(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...extraHeaders,
    },
  });
}

/** Le o corpo JSON com limite de tamanho e sem estourar em corpo invalido. */
export async function readJson<T>(request: Request, maxBytes = 64 * 1024): Promise<T | null> {
  const raw = await request.text();
  if (!raw || raw.length > maxBytes) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}
