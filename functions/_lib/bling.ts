/**
 * Bling — aplicativo privado (Onda 4.1, 2026-12-11).
 *
 * Escopo desta onda: **autorizar** a conta do atelie e manter o token vivo. A
 * exportacao de pedido (Onda B) e' o proximo passo e usa `blingFetch` daqui.
 *
 * Decisoes que valem registrar:
 *
 * 1. **JWT**: a documentacao do Bling diz que o token opaco esta descontinuado.
 *    O header `enable-jwt: 1` vai na obtencao, na renovacao e em **toda**
 *    requisicao autenticada. O token tem 1.500–3.000 caracteres.
 * 2. **Renovacao lazy**: o Pages nao tem cron. O `access_token` vale 6 h, o
 *    `refresh_token` 30 dias. `tokenValido()` renova quando faltam menos de
 *    60 s, e `blingFetch` renova de novo no 401 (token revogado antes da hora).
 * 3. **Sem cache**: o token nunca vai para o navegador nem para resposta HTTP.
 *    As rotas do painel devolvem apenas estado e datas.
 * 4. **Rate limit**: 3 req/s por conta e **20 req/60 s em `/oauth/token`**
 *    (bloqueio de 60 min se estourar). Por isso a renovacao e' centralizada
 *    nesta funcao, nunca em laco por pedido.
 *
 * Segredos: `BLING_CLIENT_ID` e `BLING_CLIENT_SECRET` (secrets do Pages).
 */

import type { Env } from './env';
import { getSetting, setSetting } from './db';

/** Host da API v3 (o mesmo que o guia oficial usa). */
export const BLING_API = 'https://api.bling.com.br/Api/v3';

/** Autorizacao (navegador) e token (servidor). */
export const BLING_AUTHORIZE_URL = 'https://www.bling.com.br/Api/v3/oauth/authorize';
export const BLING_TOKEN_URL = 'https://api.bling.com.br/Api/v3/oauth/token';

/** Renova quando faltar menos que isto para expirar (ms). */
const MARGEM_RENOVACAO_MS = 60_000;

export interface BlingTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  token_type?: string;
  scope?: string;
  error?: string;
  error_description?: string;
}

export interface BlingAuthRow {
  access_token: string;
  refresh_token: string | null;
  expires_at: number;
  scope: string | null;
  updated_at: number;
}

/** O aplicativo esta configurado? (sem os segredos nada mais funciona) */
export function blingConfigurado(env: Env): boolean {
  return Boolean(env.BLING_CLIENT_ID && env.BLING_CLIENT_SECRET);
}

/** URL para onde o atelie e' levado a autorizar a conta. */
export function urlDeAutorizacao(env: Env, state: string): string {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: env.BLING_CLIENT_ID ?? '',
    state,
  });
  return `${BLING_AUTHORIZE_URL}?${params.toString()}`;
}

function basicAuth(env: Env): string {
  // `client_id:client_secret` em base64. Nunca vai para o navegador.
  const bruto = `${env.BLING_CLIENT_ID ?? ''}:${env.BLING_CLIENT_SECRET ?? ''}`;
  return `Basic ${btoa(bruto)}`;
}

/**
 * Troca o `authorization_code` por token. O code vale 30 segundos, entao esta
 * chamada e' a primeira coisa que o callback faz.
 */
export async function trocarCodigoPorToken(
  env: Env,
  code: string,
): Promise<{ ok: true; data: BlingTokenResponse } | { ok: false; error: string }> {
  return pedirToken(env, { grant_type: 'authorization_code', code });
}

/** Renova o access token a partir do refresh token. */
export async function renovarToken(
  env: Env,
  refreshToken: string,
): Promise<{ ok: true; data: BlingTokenResponse } | { ok: false; error: string }> {
  return pedirToken(env, { grant_type: 'refresh_token', refresh_token: refreshToken });
}

/**
 * Extrai a mensagem de erro do Bling.
 *
 * O campo `error` nao tem forma unica: o OAuth devolve string
 * (`invalid_grant`), mas a API devolve **objeto** (`{type, message,
 * description}`) — visto no 429 de limite. Tratar os dois evita `[object
 * Object]` na tela e, pior, um erro de tipo dentro do handler.
 */
export function mensagemDeErro(dados: unknown, status: number): string {
  const corpo = dados as { error?: unknown; error_description?: unknown } | null;
  const erro = corpo?.error;

  if (typeof corpo?.error_description === 'string' && corpo.error_description) {
    return corpo.error_description;
  }
  if (typeof erro === 'string' && erro) return erro;
  if (erro && typeof erro === 'object') {
    const obj = erro as {
      description?: unknown;
      message?: unknown;
      type?: unknown;
      fields?: Array<{ name?: unknown; description?: unknown; message?: unknown; msg?: unknown; element?: unknown; code?: unknown }>;
    };
    let base = '';
    for (const campo of [obj.description, obj.message, obj.type]) {
      if (typeof campo === 'string' && campo) {
        base = campo;
        break;
      }
    }
    // Detalhe por campo: e' o que explica um "problemas em sua validacao".
    if (Array.isArray(obj.fields) && obj.fields.length) {
      const partes = obj.fields
        .slice(0, 6)
        .map((f) => {
          // O Bling usa `element` + `msg` (ex.: itens / "Codigo ... ja existem").
          const nome =
            (typeof f?.element === 'string' && f.element) ||
            (typeof f?.name === 'string' && f.name) ||
            '?';
          const motivo =
            [f?.msg, f?.description, f?.message].find((v) => typeof v === 'string' && v) ?? '';
          return motivo ? `${nome}: ${motivo}` : String(nome);
        });
      const detalhe = partes.join('; ');
      base = base ? `${base} (${detalhe})` : detalhe;
    }
    if (base) return base;
  }
  return `HTTP ${status}`;
}

async function pedirToken(
  env: Env,
  campos: Record<string, string>,
): Promise<{ ok: true; data: BlingTokenResponse } | { ok: false; error: string }> {
  if (!blingConfigurado(env)) return { ok: false, error: 'falta BLING_CLIENT_ID/BLING_CLIENT_SECRET' };

  let resposta: Response;
  try {
    resposta = await fetch(BLING_TOKEN_URL, {
      method: 'POST',
      headers: {
        authorization: basicAuth(env),
        'content-type': 'application/x-www-form-urlencoded',
        accept: '1.0',
        'enable-jwt': '1',
      },
      body: new URLSearchParams(campos).toString(),
    });
  } catch (erro) {
    return { ok: false, error: `falha de rede: ${String(erro)}` };
  }

  const texto = await resposta.text();
  let dados: BlingTokenResponse = {};
  try {
    dados = texto ? (JSON.parse(texto) as BlingTokenResponse) : {};
  } catch {
    return { ok: false, error: `resposta inesperada (${resposta.status})` };
  }

  if (!resposta.ok || !dados.access_token) {
    return { ok: false, error: mensagemDeErro(dados, resposta.status) };
  }

  return { ok: true, data: dados };
}

/** Le a credencial guardada (ou null quando a conta nunca autorizou). */
export async function lerAuth(db: D1Database): Promise<BlingAuthRow | null> {
  return (
    (await db
      .prepare('SELECT access_token, refresh_token, expires_at, scope, updated_at FROM bling_auth WHERE id = 1')
      .first<BlingAuthRow>()) ?? null
  );
}

/** Grava (ou substitui) a credencial unica. */
export async function gravarAuth(
  db: D1Database,
  dados: BlingTokenResponse,
  agoraMs: number,
): Promise<void> {
  const access = dados.access_token ?? '';
  if (!access) throw new Error('token vazio');

  const expira = agoraMs + Math.max(60, Number(dados.expires_in) || 3600) * 1000;
  // O refresh_token pode nao voltar numa renovacao; nesse caso preserva o atual.
  const anterior = await lerAuth(db);
  const refresh = dados.refresh_token ?? anterior?.refresh_token ?? null;

  await db
    .prepare(
      'INSERT INTO bling_auth (id, access_token, refresh_token, expires_at, scope, updated_at) ' +
        'VALUES (1, ?1, ?2, ?3, ?4, ?5) ' +
        'ON CONFLICT (id) DO UPDATE SET access_token = excluded.access_token, ' +
        'refresh_token = excluded.refresh_token, expires_at = excluded.expires_at, ' +
        'scope = excluded.scope, updated_at = excluded.updated_at',
    )
    .bind(access, refresh, expira, dados.scope ?? anterior?.scope ?? null, agoraMs)
    .run();
}

/**
 * Interruptor da exportacao automatica (Onda C).
 *
 * Fica em `settings` (nao em secret) para o atelie poder **desligar sozinho**,
 * sem deploy, se algo der errado numa venda real. Ausente = desligado: o
 * comportamento padrao continua sendo o clique manual no painel.
 */
export async function lerAutoExport(db: D1Database): Promise<boolean> {
  return (await getSetting(db, 'bling_export_auto', 'off')) === 'on';
}

export async function gravarAutoExport(db: D1Database, ligado: boolean): Promise<void> {
  await setSetting(db, 'bling_export_auto', ligado ? 'on' : 'off');
}

/** Apaga a credencial (desconectar). */
export async function apagarAuth(db: D1Database): Promise<void> {
  await db.prepare('DELETE FROM bling_auth WHERE id = 1').run();
}

/**
 * Devolve um access token utilizavel, renovando quando preciso.
 *
 * Nunca chama `/oauth/token` em paralelo por pedido: quem precisar de token usa
 * esta funcao, e um pedido por vez e' o suficiente no volume do atelie.
 */
export async function tokenValido(
  env: Env,
  db: D1Database,
  agoraMs = Date.now(),
): Promise<{ ok: true; token: string } | { ok: false; error: string; conectado: boolean }> {
  const auth = await lerAuth(db);
  if (!auth) return { ok: false, error: 'conta nao autorizada', conectado: false };

  if (auth.expires_at - MARGEM_RENOVACAO_MS > agoraMs) {
    return { ok: true, token: auth.access_token };
  }

  if (!auth.refresh_token) {
    return { ok: false, error: 'token expirado e sem refresh_token', conectado: true };
  }

  const renovado = await renovarToken(env, auth.refresh_token);
  if (!renovado.ok) {
    return { ok: false, error: `renovacao falhou: ${renovado.error}`, conectado: true };
  }

  await gravarAuth(db, renovado.data, agoraMs);
  return { ok: true, token: renovado.data.access_token ?? '' };
}

/**
 * Chamada autenticada a API do Bling.
 *
 * No 401 renova uma vez e repete — cobre o caso de o token ter sido revogado no
 * painel do Bling antes de expirar. Um segundo 401 e' devolvido como erro.
 */
export async function blingFetch(
  env: Env,
  db: D1Database,
  caminho: string,
  init: RequestInit = {},
): Promise<{ ok: boolean; status: number; data: unknown; error?: string }> {
  const caminhoLimpo = caminho.startsWith('/') ? caminho : `/${caminho}`;

  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const token = await tokenValido(env, db);
    if (!token.ok) return { ok: false, status: 401, data: null, error: token.error };

    let resposta: Response;
    try {
      resposta = await fetch(`${BLING_API}${caminhoLimpo}`, {
        ...init,
        headers: {
          ...(init.headers as Record<string, string> | undefined),
          authorization: `Bearer ${token.token}`,
          'enable-jwt': '1',
          accept: '1.0',
          ...(init.body ? { 'content-type': 'application/json' } : {}),
        },
      });
    } catch (erro) {
      return { ok: false, status: 0, data: null, error: `falha de rede: ${String(erro)}` };
    }

    const texto = await resposta.text();
    let dados: unknown = null;
    try {
      dados = texto ? JSON.parse(texto) : null;
    } catch {
      dados = texto;
    }

    if (resposta.status === 401 && tentativa === 0) {
      // Forca a renovacao: zera a expiracao guardada e repete uma vez.
      await db.prepare('UPDATE bling_auth SET expires_at = 0 WHERE id = 1').run();
      continue;
    }

    if (!resposta.ok) {
      // O Bling devolve "problemas em sua validacao" sem dizer o campo; o corpo
      // completo vai para o log da Function (diagnostico), nao para a tela.
      try {
        console.error(`[bling] ${caminhoLimpo} -> ${resposta.status} ${JSON.stringify(dados).slice(0, 1200)}`);
      } catch {
        /* log nao pode derrubar a chamada */
      }
      return { ok: false, status: resposta.status, data: dados, error: mensagemDeErro(dados, resposta.status) };
    }

    return { ok: true, status: resposta.status, data: dados };
  }

  return { ok: false, status: 401, data: null, error: 'nao autorizado apos renovar' };
}

/* -------------------------------------------------------------------------- */
/* Configuracao de destino (loja e formas de pagamento)                       */
/* -------------------------------------------------------------------------- */

/**
 * Ids da conta usados no pedido de venda.
 *
 * **Cartao do Stripe e cartao do Asaas sao formas diferentes no Bling** — o
 * atelie controla cada adquirente separadamente no financeiro, e juntar as duas
 * numa forma so estragaria a conciliacao. Por isso o mapa tem tres entradas
 * (e nao "pix" e "cartao"):
 *
 *   stripe_cartao  -> vendas em USD/EUR (Stripe)
 *   asaas_pix      -> vendas em BRL pagas por PIX
 *   asaas_cartao   -> vendas em BRL pagas por cartao
 *
 * `lojaId` e' o canal de venda (`loja.id` do pedido). Fica nulo quando a conta
 * nao tem canal proprio: o campo nao e' obrigatorio no schema do Bling.
 */
export interface BlingDestino {
  lojaId: number | null;
  stripeCartao: number | null;
  asaasPix: number | null;
  asaasCartao: number | null;
}

const CHAVES_DESTINO = {
  lojaId: 'bling_loja_id',
  stripeCartao: 'bling_forma_stripe_cartao',
  asaasPix: 'bling_forma_asaas_pix',
  asaasCartao: 'bling_forma_asaas_cartao',
} as const;

function idDaLinha(valor: string): number | null {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : null;
}

/** Le os ids guardados (todos nulos enquanto o atelie nao preenche). */
export async function lerDestino(db: D1Database): Promise<BlingDestino> {
  const [loja, stripe, pix, cartao] = await Promise.all([
    getSetting(db, CHAVES_DESTINO.lojaId, ''),
    getSetting(db, CHAVES_DESTINO.stripeCartao, ''),
    getSetting(db, CHAVES_DESTINO.asaasPix, ''),
    getSetting(db, CHAVES_DESTINO.asaasCartao, ''),
  ]);
  return {
    lojaId: idDaLinha(loja),
    stripeCartao: idDaLinha(stripe),
    asaasPix: idDaLinha(pix),
    asaasCartao: idDaLinha(cartao),
  };
}

export async function gravarDestino(db: D1Database, destino: BlingDestino): Promise<void> {
  const texto = (v: number | null): string => (v && v > 0 ? String(Math.trunc(v)) : '');
  await Promise.all([
    setSetting(db, CHAVES_DESTINO.lojaId, texto(destino.lojaId)),
    setSetting(db, CHAVES_DESTINO.stripeCartao, texto(destino.stripeCartao)),
    setSetting(db, CHAVES_DESTINO.asaasPix, texto(destino.asaasPix)),
    setSetting(db, CHAVES_DESTINO.asaasCartao, texto(destino.asaasCartao)),
  ]);
}