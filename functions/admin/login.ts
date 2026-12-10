/**
 * POST /admin/login — Onda 2.9 (2026-12-10).
 *
 * Passo 1 do login do painel: a **chave** (ADMIN_KEY).
 *
 * A chave validada nao abre o painel: ela dispara o envio de um **codigo de 6
 * digitos** para o e-mail do atelie (o segundo fator). O codigo e conferido em
 * `/admin/otp`.
 *
 * Protecao: 3 falhas (chave errada) bloqueiam o acesso por 1 hora para aquele
 * IP. A chave e comparada por HMAC, em tempo constante.
 */

import type { Env } from '../_lib/env';
import {
  OTP_MAX_AGE,
  adminKeyMatches,
  buildOtpCookieValue,
  otpCookieHeader,
} from '../_lib/admin-auth';
import {
  criarOtp,
  estaBloqueado,
  gerarCodigo,
  ipDaRequisicao,
  registrarFalha,
} from '../_lib/admin-guard';
import { enviarCodigoOtp } from '../_lib/email';
import { PAGE_HEADERS, loginPage, otpPage } from '../_lib/admin-page';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const secret = env.ADMIN_KEY;
  if (!secret) {
    return new Response(loginPage('Painel não configurado: falta a chave do admin.'), {
      status: 503,
      headers: PAGE_HEADERS,
    });
  }

  const agora = Date.now();
  const ip = ipDaRequisicao(request);

  if (await estaBloqueado(env, ip, agora)) {
    return new Response(
      loginPage('Muitas tentativas erradas. O acesso ficou bloqueado por 1 hora.'),
      { status: 429, headers: PAGE_HEADERS },
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return new Response(loginPage('Formato de envio inesperado.'), { status: 400, headers: PAGE_HEADERS });
  }

  const key = String(form.get('key') ?? '');
  const manter = form.get('manter') === '1';

  if (!key || !(await adminKeyMatches(secret, key))) {
    const total = await registrarFalha(env, ip, agora);
    const aviso = total >= 3 ? ' Acesso bloqueado por 1 hora.' : '';
    return new Response(loginPage(`Chave inválida.${aviso}`), { status: 401, headers: PAGE_HEADERS });
  }

  // Chave conferida: agora o segundo fator.
  const destino = env.EMAIL_TO ?? '';
  if (!destino) {
    return new Response(
      loginPage('O painel não tem e-mail de destino configurado (EMAIL_TO).'),
      { status: 503, headers: PAGE_HEADERS },
    );
  }

  const codigo = gerarCodigo();
  const otpId = await criarOtp(env, codigo, agora, OTP_MAX_AGE);
  if (!otpId) {
    return new Response(loginPage('Não conseguimos preparar o código. Tente de novo.'), {
      status: 500,
      headers: PAGE_HEADERS,
    });
  }

  const enviado = await enviarCodigoOtp(env, destino, codigo);
  if (!enviado.ok) {
    await env.DB.prepare('DELETE FROM admin_otp WHERE id = ?1').bind(otpId).run();
    console.error('[admin] falha no envio do OTP:', enviado.error);
    return new Response(
      loginPage(`Não conseguimos enviar o código para ${destino}. Tente de novo em instantes.`),
      { status: 502, headers: PAGE_HEADERS },
    );
  }

  const cookie = await buildOtpCookieValue(secret, otpId, agora);
  return new Response(otpPage(destino, undefined, manter), {
    status: 200,
    headers: { ...PAGE_HEADERS, 'set-cookie': otpCookieHeader(cookie) },
  });
};
