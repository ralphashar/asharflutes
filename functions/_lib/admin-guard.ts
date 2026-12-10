/**
 * Protecao do login do painel — Onda 2.9 (2026-12-10).
 *
 * Duas medidas, como pedido pelo atelie:
 *
 *   1. **Limite de tentativas**: 3 falhas (chave errada OU codigo errado) e o
 *      acesso fica bloqueado por 1 hora para aquele IP.
 *   2. **Segundo fator**: um codigo de 6 digitos enviado por e-mail para o
 *      endereco do atelie, valido por 10 minutos.
 *
 * Nada de sensivel e' gravado: o codigo entra **hasheado** (SHA-256) e a
 * contagem de falhas guarda so IP e horario.
 */

import type { Env } from './env';
import { ADMIN_BLOCK_MINUTES, ADMIN_MAX_ATTEMPTS } from './admin-auth';

/** IP de quem esta tentando. A Cloudflare sempre envia `cf-connecting-ip`. */
export function ipDaRequisicao(request: Request): string {
  return (
    request.headers.get('cf-connecting-ip') ??
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'desconhecido'
  );
}

/** Quantas falhas (chave ou codigo) houve deste IP na ultima hora. */
export async function falhasRecentes(env: Env, ip: string, agora: number): Promise<number> {
  const janela = agora - ADMIN_BLOCK_MINUTES * 60 * 1000;
  const linha = await env.DB
    .prepare('SELECT COUNT(*) AS total FROM admin_login_attempts WHERE ip = ?1 AND attempted_at > ?2')
    .bind(ip, janela)
    .first<{ total: number }>();
  return linha?.total ?? 0;
}

/** O acesso esta bloqueado? */
export async function estaBloqueado(env: Env, ip: string, agora: number): Promise<boolean> {
  return (await falhasRecentes(env, ip, agora)) >= ADMIN_MAX_ATTEMPTS;
}

/** Registra uma falha e devolve quantas ha (o bloqueio dispara na 3a). */
export async function registrarFalha(env: Env, ip: string, agora: number): Promise<number> {
  await env.DB
    .prepare('INSERT INTO admin_login_attempts (ip, attempted_at) VALUES (?1, ?2)')
    .bind(ip, agora)
    .run();
  return falhasRecentes(env, ip, agora);
}

/** Login bem-sucedido: limpa as falhas daquele IP. */
export async function limparFalhas(env: Env, ip: string): Promise<void> {
  await env.DB.prepare('DELETE FROM admin_login_attempts WHERE ip = ?1').bind(ip).run();
}

/** ------------------------------------------------------------------ */
/* Codigo de 6 digitos                                                 */
/* ------------------------------------------------------------------ */

/** Gera um codigo numerico de 6 digitos (criptografico). */
export function gerarCodigo(): string {
  const bytes = new Uint32Array(2);
  crypto.getRandomValues(bytes);
  const numero = ((bytes[0] % 1_000_000) * 4 + (bytes[1] % 4)) % 1_000_000;
  return String(numero).padStart(6, '0');
}

/** SHA-256 em hexadecimal — o codigo so e guardado assim. */
export async function hashCodigo(codigo: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codigo.trim()));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** Cria um codigo novo, guarda o hash e devolve o id. */
export async function criarOtp(env: Env, codigo: string, agora: number, validadeSegundos: number): Promise<number> {
  // Codes antigos ficam no banco, mas nao atrapalham: a verificacao usa o id.
  await env.DB.prepare('DELETE FROM admin_otp WHERE expires_at < ?1').bind(agora).run();

  const hash = await hashCodigo(codigo);
  const res = await env.DB
    .prepare('INSERT INTO admin_otp (code_hash, created_at, expires_at, attempts) VALUES (?1, ?2, ?3, 0)')
    .bind(hash, agora, agora + validadeSegundos * 1000)
    .run();
  return Number(res.meta?.last_row_id ?? 0);
}

export interface OtpRow {
  id: number;
  code_hash: string;
  created_at: number;
  expires_at: number;
  attempts: number;
}

/** Le o codigo pelo id (do cookie do passo 1). */
export async function lerOtp(env: Env, id: number): Promise<OtpRow | null> {
  const linha = await env.DB
    .prepare('SELECT id, code_hash, created_at, expires_at, attempts FROM admin_otp WHERE id = ?1')
    .bind(id)
    .first<OtpRow>();
  return linha ?? null;
}

/** O codigo confere? (compara os hashes em tempo constante) */
export async function otpConfere(env: Env, id: number, codigo: string): Promise<boolean> {
  const linha = await lerOtp(env, id);
  if (!linha) return false;
  const hash = await hashCodigo(codigo);
  if (hash.length !== linha.code_hash.length) return false;
  let diff = 0;
  for (let i = 0; i < hash.length; i += 1) diff |= hash.charCodeAt(i) ^ linha.code_hash.charCodeAt(i);
  return diff === 0;
}

/** Marca mais uma tentativa errada neste codigo. */
export async function registrarTentativaOtp(env: Env, id: number): Promise<void> {
  await env.DB.prepare('UPDATE admin_otp SET attempts = attempts + 1 WHERE id = ?1').bind(id).run();
}

/** Apaga o codigo (usado depois do acerto ou quando expira). */
export async function apagarOtp(env: Env, id: number): Promise<void> {
  await env.DB.prepare('DELETE FROM admin_otp WHERE id = ?1').bind(id).run();
}
