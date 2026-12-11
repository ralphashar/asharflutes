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
import { getOrder, getPiece, markOrderBuyerNotified, markOrderNotified, setShippedNotice } from './db';
import { addressLines } from './address';
import { CONFIRMACAO, ENVIO, normalizeLang, type Lang } from './lang';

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

  const para = env.EMAIL_TO;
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

  return enviarMensagem(env, { to: para as string, subject: assunto, text: texto, html });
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
 * Endpoint de envio. O padrao e a REST API do Cloudflare Email Sending; a
 * variavel existe para teste local (mesmo motivo do `FX_SOURCE_URL`).
 */
function apiSend(env: Env, conta: string): string {
  const base = env.EMAIL_SENDING_API_URL;
  if (base) return base.replace('{account_id}', conta);
  return `https://api.cloudflare.com/client/v4/accounts/${conta}/email/sending/send`;
}

/**
 * Envia uma mensagem pela REST API do Email Sending.
 * Funcao de baixo nivel: quem chama monta o assunto e o corpo.
 */
async function enviarMensagem(
  env: Env,
  msg: { to: string; subject: string; text: string; html: string },
): Promise<ResultadoAviso> {
  const token = env.EMAIL_SENDING_TOKEN;
  const conta = env.CLOUDFLARE_ACCOUNT_ID;
  const de = env.EMAIL_FROM;
  const ausentes: string[] = [];
  if (!token) ausentes.push('EMAIL_SENDING_TOKEN (secret do Pages)');
  if (!conta) ausentes.push('CLOUDFLARE_ACCOUNT_ID');
  if (!de) ausentes.push('EMAIL_FROM');
  if (ausentes.length) return { ok: false, error: `falta configurar: ${ausentes.join(', ')}` };

  try {
    const res = await fetch(apiSend(env, conta as string), {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        to: msg.to,
        from: de,
        reply_to: env.EMAIL_REPLY_TO ?? env.EMAIL_TO ?? de,
        subject: msg.subject,
        html: msg.html,
        text: msg.text,
      }),
    });

    if (!res.ok) {
      const corpo = await res.text().catch(() => '');
      const detalhe = corpo.slice(0, 300);

      // O erro mais comum nao e' falha de envio: e' endereco **suprimido** pela
      // Cloudflare (bounce ou reclamacao anterior). O codigo tecnico
      // (`email.sending.error.email.recipient_suppressed`) nao diz ao atelie o
      // que fazer, entao a mensagem e' traduzida.
      if (detalhe.includes('recipient_suppressed')) {
        return {
          ok: false,
          error:
            'o endereco esta na lista de supressao da Cloudflare (um envio anterior falhou). ' +
            'Remova em Compute > Email Service > Email Sending > Suppressions, ou confira se o endereco esta correto.',
        };
      }

      return { ok: false, error: `HTTP ${res.status}: ${detalhe.slice(0, 200)}` };
    }

    const retorno = (await res.json().catch(() => ({}))) as { result?: { message_id?: string } };
    return { ok: true, messageId: retorno.result?.message_id };
  } catch (erro) {
    return { ok: false, error: String(erro).slice(0, 200) };
  }
}

/**
 * E-mail de confirmacao enviado ao **comprador**, no idioma que ele escolheu
 * no site (caido em ingles quando nao vem nenhum).
 *
 * Sai so quando a venda fecha (`paid`): enquanto o pedido esta em conferencia
 * (`paid_pending_review`), o comprador nao deve receber uma confirmacao de uma
 * compra que ainda pode ser estornada.
 */
export async function notificarComprador(env: Env, orderId: string, origem: string): Promise<ResultadoAviso> {
  if (avisoDesligado(env)) {
    return { ok: false, error: 'envio desativado' };
  }

  const order = await getOrder(env.DB, orderId);
  if (!order) return { ok: false, error: 'pedido nao encontrado' };
  if (!order.customer_email) return { ok: false, error: 'comprador sem e-mail' };

  const lang: Lang = normalizeLang(order.lang);
  const texto = CONFIRMACAO[lang];
  const piece = await getPiece(env.DB, order.piece_id);

  // Titulo da peca no idioma do comprador, quando o painel traduziu.
  const tituloTraduzido =
    lang === 'pt'
      ? piece?.title_pt
      : (piece as Record<string, string | null> | null)?.[`title_${lang}`] ?? piece?.title_pt;
  const peca = `#${order.piece_id}${tituloTraduzido ? ` — ${tituloTraduzido}` : ''}`;
  const valor = formatarValor(order.amount, order.currency);
  const entrega = addressLines(order.shipping_address);

  const assunto = texto.subject(order.id, peca, valor);
  const linkPedido = `${origem}/pedido?order=${encodeURIComponent(order.id)}`;

  const corpoTexto = [
    texto.title,
    '',
    texto.lead,
    '',
    `${texto.order}: ${order.id}`,
    `${texto.piece}: ${peca}`,
    `${texto.amount}: ${valor}`,
    '',
    texto.delivery,
    ...(entrega.length ? entrega : ['—']),
    '',
    texto.nextTitle,
    texto.next,
    '',
    `${texto.statusLink} ${linkPedido}`,
    '',
    texto.thanks,
    texto.sign,
  ].join('\n');

  const linhas = (titulos: string[], valores: (string | null)[]) =>
    titulos
      .map((t, i) => {
        const v = valores[i];
        if (v === null || v === undefined || v === '') return '';
        return `<tr><td style="padding:2px 12px 2px 0;color:#8a8378;vertical-align:top">${escaparHtml(t)}</td>` +
          `<td style="padding:2px 0;color:#1c1b19">${escaparHtml(v)}</td></tr>`;
      })
      .join('');

  const corpoHtml = `<!DOCTYPE html><html><body style="margin:0;padding:20px;background:#f5f2ec;font:14px/1.6 system-ui,sans-serif;color:#1c1b19">
  <div style="max-width:640px;margin:0 auto;background:#fff;border:1px solid #e2ddd3;border-radius:10px;padding:24px">
    <p style="margin:0 0 4px;color:#a08048;font-size:11px;letter-spacing:.24em;text-transform:uppercase">Ashar Flutes</p>
    <h1 style="margin:0 0 14px;font:600 20px/1.3 Georgia,serif">${escaparHtml(texto.title)}</h1>
    <p style="margin:0 0 18px">${escaparHtml(texto.lead)}</p>
    <table style="border-collapse:collapse;width:100%;margin-bottom:18px">
      ${linhas(
        [texto.order, texto.piece, texto.amount],
        [order.id, peca, valor],
      )}
    </table>
    <h2 style="margin:0 0 6px;font:600 13px/1.4 system-ui,sans-serif;text-transform:uppercase;letter-spacing:.08em;color:#a08048">${escaparHtml(texto.delivery)}</h2>
    <p style="margin:0 0 18px">${entrega.length ? entrega.map(escaparHtml).join('<br>') : '—'}</p>
    <h2 style="margin:0 0 6px;font:600 13px/1.4 system-ui,sans-serif;text-transform:uppercase;letter-spacing:.08em;color:#a08048">${escaparHtml(texto.nextTitle)}</h2>
    <p style="margin:0 0 18px">${escaparHtml(texto.next)}</p>
    <p style="margin:0 0 18px"><a href="${escaparHtml(linkPedido)}" style="display:inline-block;padding:.7rem 1.1rem;border-radius:9px;background:#d9a95c;color:#17150f;text-decoration:none;font-weight:600;font-size:.85rem">${escaparHtml(texto.statusLink)}</a></p>
    <p style="margin:0 0 4px">${escaparHtml(texto.thanks)}</p>
    <p style="margin:0;color:#a08048">${escaparHtml(texto.sign)}</p>
  </div></body></html>`;

  return enviarMensagem(env, {
    to: order.customer_email,
    subject: assunto,
    text: corpoTexto,
    html: corpoHtml,
  });
}

/**
 * E-mail de **envio** ao comprador, com o link de rastreio.
 *
 * Sai no idioma da compra (o mesmo de `notificarComprador`) e so quando o
 * pedido ja tem `tracking_url`: sem link, o e-mail prometeria algo que o
 * comprador nao consegue acompanhar.
 */
export async function notificarRastreio(env: Env, orderId: string, origem: string): Promise<ResultadoAviso> {
  if (avisoDesligado(env)) {
    return { ok: false, error: 'envio desativado' };
  }

  const order = await getOrder(env.DB, orderId);
  if (!order) return { ok: false, error: 'pedido nao encontrado' };
  if (!order.customer_email) return { ok: false, error: 'comprador sem e-mail' };
  if (!order.tracking_url) return { ok: false, error: 'pedido sem link de rastreio' };

  const lang: Lang = normalizeLang(order.lang);
  const texto = ENVIO[lang];
  const piece = await getPiece(env.DB, order.piece_id);
  const tituloTraduzido =
    lang === 'pt'
      ? piece?.title_pt
      : (piece as Record<string, string | null> | null)?.[`title_${lang}`] ?? piece?.title_pt;
  const peca = `#${order.piece_id}${tituloTraduzido ? ` — ${tituloTraduzido}` : ''}`;
  const linkPedido = `${origem}/pedido?order=${encodeURIComponent(order.id)}`;

  const assunto = texto.subject(order.id, peca);
  const corpoTexto = [
    texto.title,
    '',
    texto.lead,
    '',
    `${texto.order}: ${order.id}`,
    `${texto.piece}: ${peca}`,
    '',
    `${texto.tracking}: ${order.tracking_url}`,
    texto.note,
    '',
    `${texto.statusLink} ${linkPedido}`,
    '',
    texto.thanks,
    texto.sign,
  ].join('\n');

  const corpoHtml = `<!DOCTYPE html><html><body style="margin:0;padding:20px;background:#f5f2ec;font:14px/1.6 system-ui,sans-serif;color:#1c1b19">
  <div style="max-width:640px;margin:0 auto;background:#fff;border:1px solid #e2ddd3;border-radius:10px;padding:24px">
    <p style="margin:0 0 4px;color:#a08048;font-size:11px;letter-spacing:.24em;text-transform:uppercase">Ashar Flutes</p>
    <h1 style="margin:0 0 14px;font:600 20px/1.3 Georgia,serif">${escaparHtml(texto.title)}</h1>
    <p style="margin:0 0 18px">${escaparHtml(texto.lead)}</p>
    <table style="border-collapse:collapse;width:100%;margin-bottom:18px">
      <tr><td style="padding:2px 12px 2px 0;color:#8a8378">${escaparHtml(texto.order)}</td><td style="padding:2px 0">${escaparHtml(order.id)}</td></tr>
      <tr><td style="padding:2px 12px 2px 0;color:#8a8378">${escaparHtml(texto.piece)}</td><td style="padding:2px 0">${escaparHtml(peca)}</td></tr>
    </table>
    <h2 style="margin:0 0 6px;font:600 13px/1.4 system-ui,sans-serif;text-transform:uppercase;letter-spacing:.08em;color:#a08048">${escaparHtml(texto.tracking)}</h2>
    <p style="margin:0 0 10px"><a href="${escaparHtml(order.tracking_url)}" style="display:inline-block;padding:.7rem 1.1rem;border-radius:9px;background:#d9a95c;color:#17150f;text-decoration:none;font-weight:600;font-size:.85rem">${escaparHtml(order.tracking_url)}</a></p>
    <p style="margin:0 0 18px;color:#8a8378;font-size:12px">${escaparHtml(texto.note)}</p>
    <p style="margin:0 0 18px"><a href="${escaparHtml(linkPedido)}" style="color:#a08048">${escaparHtml(texto.statusLink)}</a> ${escaparHtml(linkPedido)}</p>
    <p style="margin:0 0 4px">${escaparHtml(texto.thanks)}</p>
    <p style="margin:0;color:#a08048">${escaparHtml(texto.sign)}</p>
  </div></body></html>`;

  return enviarMensagem(env, {
    to: order.customer_email,
    subject: assunto,
    text: corpoTexto,
    html: corpoHtml,
  });
}

/**
 * Envia o aviso de envio e registra o resultado no pedido
 * (`shipped_notified_at` / `shipped_notified_error`). Nunca lanca.
 */
export async function avisarRastreio(env: Env, orderId: string, origem: string): Promise<ResultadoAviso> {
  if (avisoDesligado(env)) {
    return { ok: false, error: 'envio desativado' };
  }

  let resultado: ResultadoAviso;
  try {
    resultado = await notificarRastreio(env, orderId, origem);
  } catch (erro) {
    resultado = { ok: false, error: String(erro).slice(0, 200) };
  }
  try {
    await setShippedNotice(env.DB, orderId, { enviado: resultado.ok, erro: resultado.error ?? null });
  } catch {
    /* registrar o resultado nao pode derrubar o envio */
  }
  return resultado;
}

/**
 * Envia a confirmacao ao comprador e registra o resultado no pedido
 * (`buyer_notified_at` / `buyer_notified_error`). Nunca lanca.
 */
export async function avisarComprador(env: Env, orderId: string, origem: string): Promise<ResultadoAviso> {
  if (avisoDesligado(env)) {
    return { ok: false, error: 'envio desativado' };
  }

  let resultado: ResultadoAviso;
  try {
    resultado = await notificarComprador(env, orderId, origem);
  } catch (erro) {
    resultado = { ok: false, error: String(erro).slice(0, 200) };
  }

  try {
    await markOrderBuyerNotified(
      env.DB,
      orderId,
      resultado.ok ? Date.now() : null,
      resultado.ok ? null : (resultado.error ?? 'erro desconhecido').slice(0, 300),
    );
  } catch {
    // Falha ao registrar o resultado tambem nao pode derrubar o webhook.
  }

  return resultado;
}

/**
 * Envia o codigo de 6 digitos do login do painel para o endereco do atelie.
 *
 * E o **segundo fator**: a chave (ADMIN_KEY) e o codigo. O codigo nunca e
 * registrado em texto claro — nem no banco, nem no historico, nem aqui.
 */
export async function enviarCodigoOtp(env: Env, para: string, codigo: string): Promise<ResultadoAviso> {
  const valido = 10;
  const assunto = `Codigo de acesso do painel — ${codigo}`;

  const texto = [
    'Codigo de acesso do painel Ashar Flutes',
    '',
    `Codigo: ${codigo}`,
    '',
    `O codigo vale por ${valido} minutos e so pode ser usado uma vez.`,
    'Se voce nao pediu este acesso, troque a chave do painel.',
  ].join('\n');

  const html = `<!DOCTYPE html><html><body style="margin:0;padding:20px;background:#f5f2ec;font:15px/1.6 system-ui,sans-serif;color:#241f18">
  <div style="max-width:30rem;margin:0 auto;background:#fff;border:1px solid #e2ddd3;border-radius:10px;padding:24px;text-align:center">
    <p style="margin:0 0 4px;color:#8a6a28;font-size:11px;letter-spacing:.24em;text-transform:uppercase">Ashar Flutes</p>
    <h1 style="margin:0 0 16px;font:600 18px/1.3 Georgia,serif">Codigo de acesso do painel</h1>
    <p style="margin:0 0 18px;color:#5d6b5e">Digite este codigo no painel:</p>
    <p style="margin:0 0 18px;font:600 32px/1 Georgia,serif;letter-spacing:.32em;color:#241f18">${escaparHtml(codigo)}</p>
    <p style="margin:0;color:#8b8375;font-size:13px">Vale por ${valido} minutos e so pode ser usado uma vez.<br>
      Se voce nao pediu este acesso, troque a chave do painel.</p>
  </div></body></html>`;

  return enviarMensagem(env, { to: para, subject: assunto, text: texto, html });
}

/**
 * E-mail de teste, disparado pelo painel. Nao grava nada no pedido.
 */
export async function enviarTeste(env: Env, origem: string): Promise<ResultadoAviso> {
  if (avisoDesligado(env)) {
    return { ok: false, error: 'o aviso esta desligado (EMAIL_SENDING_ENABLED = "off")' };
  }

  const ausentes = faltando(env);
  if (ausentes.length) {
    return { ok: false, error: `falta configurar: ${ausentes.join(', ')}` };
  }

  const agora = new Date().toISOString();
  return enviarMensagem(env, {
    to: env.EMAIL_TO as string,
    subject: `Teste de aviso de venda — Ashar Flutes — ${agora}`,
    text: `Teste do aviso de venda.\n\nSe voce esta lendo isto, o envio de e-mail esta funcionando.\nEnviado em ${agora}.\nPainel: ${origem}/admin`,
    html:
      '<p style="font:14px system-ui,sans-serif">Teste do aviso de venda.</p>' +
      `<p style="font:14px system-ui,sans-serif">Se voce esta lendo isto, o envio de e-mail esta funcionando. Enviado em ${escaparHtml(agora)}.</p>`,
  });
}
