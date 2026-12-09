/**
 * Onda 0 — fundacao da camada de Functions.
 *
 * Endpoint de verificacao de vida: nao le segredo nenhum, nao chama API
 * externa e nao toca em estado. Serve apenas para provar que a Function
 * roda no ambiente esperado (local, preview de homologacao ou producao).
 */

interface Env {
  /** Nome do ambiente, definido como variavel (nao segredo) no Pages. */
  ENVIRONMENT?: string;
  /** Identificador de build/deploy, definido como variavel (nao segredo). */
  BUILD_ID?: string;
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const body = {
    ok: true,
    env: context.env.ENVIRONMENT ?? 'unset',
    build: context.env.BUILD_ID ?? 'unset',
  };

  return Response.json(body, {
    headers: {
      'cache-control': 'no-store',
    },
  });
};
