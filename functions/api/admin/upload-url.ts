/**
 * POST /api/admin/upload-url — Onda 1' (2026-12-09).
 *
 * Gera uma URL pre-assinada de PUT no R2 para o navegador enviar o video
 * direto para o bucket, sem passar o arquivo pela Function (limite de corpo da
 * requisicao) e sem expor credencial.
 *
 * A URL vale 15 minutos e assina o `Content-Type`: o upload falha se o
 * navegador enviar outro tipo. O bucket precisa ter CORS permitindo PUT e o
 * cabecalho `Content-Type` a partir da origem do site.
 *
 * Segredos necessarios: R2_ACCESS_KEY_ID e R2_SECRET_ACCESS_KEY (token de API
 * do R2 com permissao de escrita no bucket). Sem eles responde 503.
 */

import { AwsClient } from 'aws4fetch';
import type { Env } from '../../_lib/env';
import { json, readJson } from '../../_lib/env';
import { requireAdmin } from '../../_lib/admin-auth';

const MAX_BYTES = 300 * 1024 * 1024;
const EXPIRES_SECONDS = 900;
const EXTENSIONS: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};
const ID_RE = /^\d{1,4}$/;

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const denied = await requireAdmin(request, env);
  if (denied) return denied;

  const body = await readJson<{ piece_id?: unknown; content_type?: unknown; size?: unknown }>(request);
  if (!body) return json({ error: 'corpo invalido' }, 400);

  const rawId = typeof body.piece_id === 'string' || typeof body.piece_id === 'number' ? String(body.piece_id).trim() : '';
  if (!ID_RE.test(rawId)) return json({ error: 'piece_id invalido' }, 400);

  const contentType = typeof body.content_type === 'string' ? body.content_type : '';
  const extension = EXTENSIONS[contentType];
  if (!extension) return json({ error: 'tipo de video nao aceito: use mp4, webm ou mov' }, 400);

  const size = Number(body.size);
  if (!Number.isFinite(size) || size <= 0 || size > MAX_BYTES) {
    return json({ error: `tamanho invalido: maximo ${Math.round(MAX_BYTES / 1024 / 1024)} MB` }, 400);
  }

  const accountId = env.CLOUDFLARE_ACCOUNT_ID;
  const bucket = env.R2_BUCKET_NAME;
  if (!env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY || !accountId || !bucket) {
    return json({ error: 'upload nao configurado: faltam as credenciais de API do R2' }, 503);
  }

  const pieceId = rawId.padStart(3, '0');
  const key = `${pieceId}-${Date.now()}.${extension}`;

  const client = new AwsClient({
    service: 's3',
    region: 'auto',
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
  });

  const target = `https://${accountId}.r2.cloudflarestorage.com/${bucket}/videos/${key}?X-Amz-Expires=${EXPIRES_SECONDS}`;
  const signed = await client.sign(
    new Request(target, { method: 'PUT', headers: { 'Content-Type': contentType } }),
    { aws: { signQuery: true, allHeaders: true } },
  );

  return json({ key, putUrl: signed.url.toString(), expiresIn: EXPIRES_SECONDS });
};
