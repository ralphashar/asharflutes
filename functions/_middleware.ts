/**
 * Portão de acesso de homologação — Onda 0.5 (2026-12-09).
 *
 * Roda na frente de todas as rotas do projeto Pages, inclusive dos arquivos
 * estáticos. Regras:
 *
 *   ACCESS_GATE=off            -> portão desligado (rollback / go-live)
 *   /acesso, /api/webhook/*    -> passa (webhook valida assinatura/token no handler)
 *   cookie de homologação      -> passa
 *   qualquer outra requisição  -> 403, sem indexação
 *
 * Sem HOMOLOGACAO_KEY configurada o portão nega tudo: é mais seguro do que abrir.
 *
 * **Indexação (Onda 2.9)**: com o portão desligado, o site só é indexado
 * quando há peça no acervo. Catálogo vazio -> todas as respostas recebem
 * `x-robots-tag: noindex, nofollow`.
 */

import {
  COOKIE_NAME,
  PUBLIC_PATHS,
  forbidden,
  normalizePath,
  parseCookies,
  verifyCookieValue,
  withNoIndex,
} from './_lib/gate';
import { catalogoVazio } from './_lib/seo';

interface Env {
  /** 'off' desliga o portão. Qualquer outro valor (ou ausente) mantém ligado. */
  ACCESS_GATE?: string;
  /** Chave de homologação — secret do Pages, nunca no repositório. */
  HOMOLOGACAO_KEY?: string;
  /** Banco do catalogo — usado para saber se o site pode ser indexado. */
  DB: D1Database;
}

export const onRequest: PagesFunction<Env> = async (context) => {
  const { request, env } = context;

  if ((env.ACCESS_GATE ?? 'on').toLowerCase() === 'off') {
    // Site aberto: indexa somente se houver peca cadastrada.
    try {
      if (await catalogoVazio(env)) {
        return withNoIndex(context.next());
      }
    } catch {
      // Falha na verificacao: segue sem bloquear o site.
    }
    return context.next();
  }

  const path = normalizePath(new URL(request.url).pathname);
  if (path === null) {
    return forbidden();
  }

  if (PUBLIC_PATHS.has(path)) {
    return withNoIndex(context.next());
  }

  const secret = env.HOMOLOGACAO_KEY;
  if (!secret) {
    return forbidden();
  }

  const cookie = parseCookies(request.headers.get('cookie'))[COOKIE_NAME];
  if (!(await verifyCookieValue(secret, cookie, Date.now()))) {
    return forbidden();
  }

  return withNoIndex(context.next());
};
