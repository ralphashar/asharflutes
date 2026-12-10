/**
 * POST /admin/otp — Onda 2.9 (2026-12-10).
 *
 * Passo 2 do login do painel: o **codigo de 6 digitos** que chegou por e-mail.
 *
 * O cookie do passo 1 (`ashar_admin_otp`) prova que a chave ja foi conferida;
 * ele carrega o id do codigo e expira em 10 minutos. Aqui o codigo e
 * comparado com o **hash** guardado no D1 (o codigo em si nunca e gravado).
 *
 * Acerto: a sessao do painel e aberta (12 h, ou 30 dias com "manter
 * conectado") e as falhas daquele IP sao limpas.
 * Erro: conta como tentativa; 3 falhas (chave ou codigo) bloqueiam 1 hora.
 */

import type { Env } from '../_lib/env';
import {
  ADMIN_MAX_AGE,
  ADMIN_MAX_AGE_LONG,
  ADMIN_OTP_COOKIE,
  adminCookieHeader,
  buildAdminCookieValue,
  otpCookieHeader,
  verifyOtpCookieValue,
} from '../_lib/admin-auth';
import {
  apagarOtp,
  ipDaRequisicao,
  lerOtp,
  limparFalhas,
  otpConfere,
  registrarFalha,
  registrarTentativaOtp,
} from '../_lib/admin-guard';
import { parseCookies } from '../_lib/gate';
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
  const destino = env.EMAIL_TO ?? '';

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return new Response(otpPage(destino, 'Formato de envio inesperado.'), {
      status: 400,
      headers: PAGE_HEADERS,
    });
  }

  const codigo = String(form.get('codigo') ?? '').trim();
  const manter = form.get('manter') === '1';

  const cookiePasso = parseCookies(request.headers.get('cookie'))[ADMIN_OTP_COOKIE];
  const otpId = await verifyOtpCookieValue(secret, cookiePasso, agora);
  if (!otpId) {
    return new Response(otpPage(destino, 'A sessão do código expirou. Volte e peça um novo.', manter), {
      status: 401,
      headers: PAGE_HEADERS,
    });
  }

  const linha = await lerOtp(env, otpId);
  if (!linha || linha.expires_at < agora) {
    return new Response(otpPage(destino, 'O código expirou. Volte e peça um novo.', manter), {
      status: 401,
      headers: PAGE_HEADERS,
    });
  }

  if (!/^[0-9]{6}$/.test(codigo) || !(await otpConfere(env, otpId, codigo))) {
    await registrarTentativaOtp(env, otpId);
    const total = await registrarFalha(env, ip, agora);
    const aviso = total >= 3 ? ' Acesso bloqueado por 1 hora.' : '';
    return new Response(otpPage(destino, `Código inválido.${aviso}`, manter), {
      status: 401,
      headers: PAGE_HEADERS,
    });
  }

  // Codigo certo: abre a sessao e limpa as falhas.
  await apagarOtp(env, otpId);
  await limparFalhas(env, ip);

  const maxAge = manter ? ADMIN_MAX_AGE_LONG : ADMIN_MAX_AGE;
  const valor = await buildAdminCookieValue(secret, agora, maxAge);

  const headers = new Headers(PAGE_HEADERS);
  headers.set('location', '/admin');
  headers.append('set-cookie', adminCookieHeader(valor, maxAge));
  // O cookie do passo 1 morre junto com ele.
  headers.append(
    'set-cookie',
    `${ADMIN_OTP_COOKIE}=; Path=/admin; HttpOnly; Secure; SameSite=Lax; Max-Age=0`,
  );

  return new Response(null, { status: 303, headers });
};

/** Sem POST nao ha o que fazer: volta para a tela de login. */
export const onRequestGet: PagesFunction<Env> = async () =>
  new Response(null, { status: 302, headers: { ...PAGE_HEADERS, location: '/admin/login' } });
