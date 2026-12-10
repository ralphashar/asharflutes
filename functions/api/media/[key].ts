/**
 * GET /api/media/:key — Onda 1' (2026-12-09).
 *
 * Serve o video da peca a partir do R2, com suporte a `Range` (o navegador
 * precisa disso para arrastar a linha do tempo).
 *
 * Por que por aqui e nao por dominio proprio: `media.asharflutes.com` hoje cai
 * na regra de redirect da zona, e o bucket nao precisa ficar publico. A URL e
 * estavel e pode ser cacheada por um ano — a chave inclui carimbo de tempo,
 * entao reenviar um video para a mesma peca gera outra chave.
 *
 * A chave e um unico segmento: sem barras, sem `..`, sem escapar do prefixo.
 */

import type { Env } from '../../_lib/env';

const KEY_RE = /^[A-Za-z0-9_-]{1,40}\.(mp4|webm|mov|jpg|jpeg|png|webp)$/;
const CONTENT_TYPES: Record<string, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};
const EXTENSOES_VIDEO = ['mp4', 'webm', 'mov'];

/**
 * Resposta 404. Fica em funcao (e nao em constante de modulo) de proposito:
 * construir `Response` no escopo global do Worker nao e permitido.
 */
function notFound(): Response {
  return new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
}

export const onRequestGet: PagesFunction<Env> = async ({ params, request, env }) => {
  const key = typeof params.key === 'string' ? params.key : '';
  if (!KEY_RE.test(key)) return notFound();

  const extension = key.slice(key.lastIndexOf('.') + 1);
  const contentType = CONTENT_TYPES[extension] ?? 'application/octet-stream';
  // Video vai para `videos/`; as imagens (capa e foto) para `imagens/`.
  const r2Key = `${EXTENSOES_VIDEO.indexOf(extension) >= 0 ? 'videos' : 'imagens'}/${key}`;

  const baseHeaders = (): Headers => {
    const headers = new Headers({
      'content-type': contentType,
      'accept-ranges': 'bytes',
      'cache-control': 'public, max-age=31536000, immutable',
    });
    return headers;
  };

  const rangeHeader = request.headers.get('range');
  const match = rangeHeader ? /^bytes=(\d+)-(\d*)$/.exec(rangeHeader.trim()) : null;

  if (!match) {
    const object = await env.VIDEOS.get(r2Key);
    if (!object) return notFound();
    const headers = baseHeaders();
    headers.set('etag', object.httpEtag);
    headers.set('content-length', String(object.size));
    return new Response(object.body, { status: 200, headers });
  }

  const head = await env.VIDEOS.head(r2Key);
  if (!head) return notFound();

  const total = head.size;
  const start = Number(match[1]);
  if (!Number.isFinite(start) || start >= total) {
    return new Response(null, {
      status: 416,
      headers: { 'content-range': `bytes */${total}`, 'cache-control': 'no-store' },
    });
  }

  const requestedEnd = match[2] ? Number(match[2]) : total - 1;
  const end = Math.min(Number.isFinite(requestedEnd) ? requestedEnd : total - 1, total - 1);
  if (end < start) return notFound();

  const object = await env.VIDEOS.get(r2Key, { range: { offset: start, length: end - start + 1 } });
  if (!object) return notFound();

  const headers = baseHeaders();
  headers.set('etag', head.httpEtag);
  headers.set('content-range', `bytes ${start}-${end}/${total}`);
  headers.set('content-length', String(end - start + 1));
  return new Response(object.body, { status: 206, headers });
};
