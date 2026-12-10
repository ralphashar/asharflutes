/**
 * Aviso de venda por e-mail — Onda 2.7 (2026-12-09).
 *
 * Caminho escolhido: **REST API do Cloudflare Email Sending**
 * (`POST /accounts/{account_id}/email/sending/send`). O Pages Functions nao
 * aceita o binding `send_email` — a lista de bindings do Pages (KV, D1, R2,
 * Durable Objects, Workers AI, Service, Queue, Hyperdrive, Vectorize,
 * Analytics Engine, vars e secrets) nao inclui o envio de e-mail. A API
 * funciona de qualquer aplicacao, com um token da conta.
 *
 * Exigencias do lado do Cloudflare (nao dependem do codigo):
 *   1. o **dominio de envio** precisa estar onboarded em Email Sending — a
 *      Cloudflare cria os registros de MX/SPF em `cf-bounce.<dominio>`, o DKIM
 *      em `cf-bounce._domainkey.<dominio>` e o DMARC em `_dmarc.<dominio>`;
 *   2. no plano **Free** so se envia para enderecos de destino **verificados**
 *      na conta; no Workers Paid, para qualquer destinatario;
 *   3. o token da conta precisa da permissao **"Email Sending: Edit"**.
 *
 * O aviso **nunca derruba o webhook**: se o envio falhar, o pedido continua
 * registrado e o erro fica gravado em `orders.notified_error`, para o painel
 * mostrar o que houve.
 */

import type { Env } from './env';
import { getOrder, getPiece, markOrderNotified } from './db';
import { addressLines } from './address';

export interface ResultadoAviso {
  ok: boolean;
  error?: string;
  messageId?: string;
}

/** Escapa texto do comprador antes de entrar no HTML. */
function escaparHtml(valor: string): string {
  return valor.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string,
  );
}

function formatarValor(amount: number, currency: string): string {
  const valor = amount / 100;
  const simbolo = currency === 'brl' ? 'R$ ' : currency === 'eur' ? '€' : '$';
  return `${simbolo}${valor.toFixed(2)} ${currency.toUpperCase()}`;
}

function rotuloStatus(status: string): string {
  if (status === 'paid') return 'Venda confirmada';
  if (status === 'paid_pending_review') return 'Venda para conferir (fora da reserva)';
  return `Pagamento recebido (${status})`;
}

/** Lista o que falta para o aviso poder sair (mensagem para o painel). */
function faltando(env: Env): string[] {
  const ausentes: string[] = [];
  if (!env.EMAIL_SENDING_TOKEN) ausentes.push('EMAIL_SENDING_TOKEN (secret do Pages)');
  if (!env.CLOUDFLARE_ACCOUNT_ID) ausentes.push('CLOUDFLARE_ACCOUNT_ID');
  if (!env.EMAIL_FROM) ausentes.push('EMAIL_FROM');
  if (!env.EMAIL_TO) ausentes.push('EMAIL_TO');
  return ausentes;
}

/** O aviso esta desligado (`EMAIL_SENDING_ENABLED = "off"`)? */
export function avisoDesligado(env: Env): boolean {
  return (env.EMAIL_SENDING_ENABLED ?? 'off').toLowerCase() === 'off';
}

export interface AvisoVenda {
  orderId: string;
  /** `paid` ou `paid_pending_review`. */
  status: string;
  /** Origem do site, para montar o link do painel. */
  origem: string;
}

/**
 * Monta e envia o aviso de venda. Devolve o resultado; **nao lanca**.
 */
export async function notificarVendaPaga(env: Env, dados: AvisoVenda): Promise<ResultadoAviso> {
  if (avisoDesligado(env)) {
    return { ok: false, error: 'envio desativado' };
  }

  const token = env.EMAIL_SENDING_TOKEN;
  const conta = env.CLOUDFLARE_ACCOUNT_ID;
  const para = env.EMAIL_TO;
  const de = env.EMAIL_FROM;
  const ausentes = faltando(env);
  if (ausentes.length) {
    return { ok: false, error: `falta configurar: ${ausentes.join(', ')}` };
  }

  const order = await getOrder(env.DB, dados.orderId);
  if (!order) return { ok: false, error: 'pedido nao encontrado' };
  const piece = await getPiece(env.DB, order.piece_id);

  const valor = formatarValor(order.amount, order.currency);
  const entrega = addressLines(order.shipping_address);
  const titulo = piece?.title_pt ?? null;

  const assunto = `${rotuloStatus(dados.status)} — peça #${order.piece_id}${titulo ? ` — ${titulo}` : ''} — ${valor}`;

  const texto = [
    rotuloStatus(dados.status),
    '',
    `Pedido:      ${order.id}`,
    `Peça:        #${order.piece_id}${titulo ? ` — ${titulo}` : ''}`,
    piece?.type_label ? `Tipo:        ${piece.type_label}` : null,
    piece?.length ? `Comprimento: ${piece.length}` : null,
    piece?.tuning ? `Afinação:   ${piece.tuning}` : null,
    `Valor:       ${valor}`,
    `Pagamento:   ${order.gateway}${order.gateway_ref ? ` (${order.gateway_ref})` : ''}`,
    '',
    'Comprador',
    `Nome:        ${order.customer_name ?? '—'}`,
    `E-mail:      ${order.customer_email ?? '—'}`,
    `Telefone:    ${order.customer_phone ?? '—'}`,
    '',
    'Endereço de entrega',
    ...(entrega.length ? entrega : ['—']),
    '',
    `Painel: ${dados.origem}/admin`,
  ]
    .filter((linha): linha is string => linha !== null)
    .join('\n');

  const linhasHtml = (titulos: string[], valores: (string | null)[]) =>
    titulos
      .map((tituloHtml, i) => {
        const valor = valores[i];
        if (valor === null || valor === undefined || valor === '') return '';
        return `<tr><td style="padding:2px 12px 2px 0;color:#8a8378;vertical-align:top">${tituloHtml}</td>` +
          `<td style="padding:2px 0;color:#1c1b19">${escaparHtml(valor)}</td></tr>`;
      })
      .join('');

  const html = `<!DOCTYPE html><html><body style="margin:0;padding:20px;background:#f5f2ec;font:14px/1.6 system-ui,sans-serif;color:#1c1b19">
  <div style="max-width:640px;margin:0 auto;background:#fff;border:1px solid #e2ddd3;border-radius:10px;padding:24px">
    <p style="margin:0 0 4px;color:#a08048;font-size:11px;letter-spacing:.24em;text-transform:uppercase">Ashar Flutes</p>
    <h1 style="margin:0 0 18px;font:600 20px/1.3 Georgia,serif">${escaparHtml(rotuloStatus(dados.status))}</h1>
    <table style="border-collapse:collapse;width:100%;margin-bottom:18px">
      ${linhasHtml(
        ['Pedido', 'Peça', 'Tipo', 'Comprimento', 'Afinação', 'Valor', 'Pagamento'],
        [
          order.id,
          `#${order.piece_id}${titulo ? ` — ${titulo}` : ''}`,
          piece?.type_label ?? null,
          piece?.length ?? null,
          piece?.tuning ?? null,
          valor,
          `${order.gateway}${order.gateway_ref ? ` (${order.gateway_ref})` : ''}`,
        ],
      )}
    </table>
    <h2 style="margin:0 0 6px;font:600 13px/1.4 system-ui,sans-serif;text-transform:uppercase;letter-spacing:.08em;color:#a08048">Comprador</h2>
    <table style="border-collapse:collapse;width:100%;margin-bottom:18px">
      ${linhasHtml(
        ['Nome', 'E-mail', 'Telefone'],
        [order.customer_name ?? '—', order.customer_email ?? '—', order.customer_phone ?? '—'],
      )}
    </table>
    <h2 style="margin:0 0 6px;font:600 13px/1.4 system-ui,sans-serif;text-transform:uppercase;letter-spacing:.08em;color:#a08048">Endereço de entrega</h2>
    <p style="margin:0 0 18px">${entrega.length ? entrega.map(escaparHtml).join('<br>') : '—'}</p>
    <p style="margin:0"><a href="${escaparHtml(dados.origem)}/admin" style="color:#a08048">Abrir o painel</a></p>
  </div></body></html>`;

  try {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${conta}/email/sending/send`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        to: para,
        from: de,
        reply_to: env.EMAIL_REPLY_TO ?? para,
        subject: assunto,
        html,
        text: texto,
      }),
    });

    if (!res.ok) {
      const corpo = await res.text().catch(() => '');
      return { ok: false, error: `HTTP ${res.status}: ${corpo.slice(0, 200)}` };
    }

    const retorno = (await res.json().catch(() => ({}))) as { result?: { message_id?: string } };
    return { ok: true, messageId: retorno.result?.message_id };
  } catch (erro) {
    return { ok: false, error: String(erro).slice(0, 200) };
  }
}

/**
 * Envia o aviso e registra o resultado no pedido (`notified_at` / `notified_error`).
 * Nunca lanca: quem chama e o webhook, e o webhook nao pode falhar por e-mail.
 */
export async function avisarVenda(env: Env, dados: AvisoVenda): Promise<ResultadoAviso> {
  // Desligado: nao marca nada no pedido. Sem isso, toda venda mostraria
  // "falhou: envio desativado" na coluna Aviso do painel.
  if (avisoDesligado(env)) {
    return { ok: false, error: 'envio desativado' };
  }

  let resultado: ResultadoAviso;
  try {
    resultado = await notificarVendaPaga(env, dados);
  } catch (erro) {
    resultado = { ok: false, error: String(erro).slice(0, 200) };
  }

  try {
    await markOrderNotified(
      env.DB,
      dados.orderId,
      resultado.ok ? Date.now() : null,
      resultado.ok ? null : (resultado.error ?? 'erro desconhecido').slice(0, 300),
    );
  } catch {
    // Falha ao registrar o resultado tambem nao pode derrubar o webhook.
  }

  return resultado;
}

/**
 * E-mail de teste, disparado pelo painel. Nao grava nada no pedido.
 */
export async function enviarTeste(env: Env, origem: string): Promise<ResultadoAviso> {
  if (avisoDesligado(env)) {
    return { ok: false, error: 'o aviso esta desligado (EMAIL_SENDING_ENABLED = "off")' };
  }

  const token = env.EMAIL_SENDING_TOKEN;
  const conta = env.CLOUDFLARE_ACCOUNT_ID;
  const para = env.EMAIL_TO;
  const de = env.EMAIL_FROM;
  const ausentes = faltando(env);
  if (ausentes.length) {
    return { ok: false, error: `falta configurar: ${ausentes.join(', ')}` };
  }

  const agora = new Date().toISOString();
  try {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${conta}/email/sending/send`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        to: para,
        from: de,
        reply_to: env.EMAIL_REPLY_TO ?? para,
        subject: `Teste de aviso de venda — Ashar Flutes — ${agora}`,
        text: `Teste do aviso de venda.\n\nSe voce esta lendo isto, o envio de e-mail esta funcionando.\nEnviado em ${agora}.\nPainel: ${origem}/admin`,
        html:
          '<p style="font:14px system-ui,sans-serif">Teste do aviso de venda.</p>' +
          `<p style="font:14px system-ui,sans-serif">Se voce esta lendo isto, o envio de e-mail esta funcionando. Enviado em ${escaparHtml(agora)}.</p>`,
      }),
    });

    if (!res.ok) {
      const corpo = await res.text().catch(() => '');
      return { ok: false, error: `HTTP ${res.status}: ${corpo.slice(0, 200)}` };
    }
    const retorno = (await res.json().catch(() => ({}))) as { result?: { message_id?: string } };
    return { ok: true, messageId: retorno.result?.message_id };
  } catch (erro) {
    return { ok: false, error: String(erro).slice(0, 200) };
  }
}
