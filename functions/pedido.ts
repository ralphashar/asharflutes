/**
 * GET /pedido — Onda 2.5 (2026-12-09).
 *
 * Pagina de retorno do gateway: e o que o comprador ve depois de pagar (ou de
 * cancelar), e tambem o comprovante que ele pode guardar.
 *
 * O estado vem do D1 (fonte interna), nao de parametro da URL: a URL so
 * identifica o pedido. Nenhum valor vem do navegador.
 *
 * Estados possiveis:
 *   paid               -> pagamento confirmado e peca reservada/vendida
 *   pending            -> pagamento em andamento (a pagina se atualiza sozinha)
 *   paid_pending_review-> pagamento recebido, aguardando conferencia do atelie
 *   expired            -> sessao expirou sem pagamento; a peca voltou ao acervo
 *   refunded           -> pagamento estornado
 */

import type { Env } from './_lib/env';
import { getOrder, getPiece } from './_lib/db';
import { SITE_BASE_CSS, SITE_HEADER_HTML, SITE_HEAD } from './_lib/site-style';

// `pieces.id` vai de 1 a 4 digitos (com padStart(3)), entao o id do pedido pode
// ter 3 **ou** 4 digitos: `ASHAR-1300-...` e' valido. Com `\d{3}` fixo, todo
// pedido de peca 1000+ dava 400 na pagina publica.
const ORDER_ID_RE = /^ASHAR-\d{3,4}-[A-Z0-9]{1,16}$/;

const STYLE = `
  ${SITE_BASE_CSS}
  body { min-height: 100vh; display: flex; flex-direction: column; }
  main { width: min(44rem, 100%); margin: auto; padding: 0 1rem 2rem; }
  .card { background: var(--site-card); border: 1px solid var(--site-borda); border-radius: 18px; padding: 2.2rem; }
  h1 { font-size: 1.6rem; margin: .6rem 0 1rem; }
  .estado { display: inline-block; padding: .35rem .8rem; border-radius: 999px; font-size: .72rem;
            letter-spacing: .14em; text-transform: uppercase; border: 1px solid; margin-bottom: .4rem; }
  .ok { color: #a8d6b5; border-color: #2f5a3c; background: #14251a; }
  .pend { color: #e6c98a; border-color: #5a4a2a; background: #241f14; }
  .erro { color: #e8b7ac; border-color: #5a2f2a; background: #251716; }
  p { color: var(--site-salvia); font-size: .95rem; margin: .6rem 0; }
  dl { display: grid; grid-template-columns: 9rem 1fr; gap: .5rem 1rem; margin: 1.6rem 0 0;
       padding-top: 1.4rem; border-top: 1px solid var(--site-borda); font-size: .9rem; }
  dt { color: var(--site-salvia); }
  dd { margin: 0; color: var(--site-claro); }
  .endereco { white-space: pre-line; }
  .rodape { margin-top: 1.4rem; font-size: .8rem; color: var(--site-salvia); }
  .erro-box { border-left: 3px solid #8a4438; padding: .8rem 1rem; background: #1d1615; border-radius: 0 8px 8px 0; }
  code { background: #0a1a11; padding: .1rem .4rem; border-radius: 5px; font-size: .85em; color: var(--site-ouro-claro); }
`;

interface OrderView {
  titulo: string;
  estado: string;
  estadoClasse: 'ok' | 'pend' | 'erro';
  mensagem: string;
  detalhe: string;
  pedidoId: string;
  pecaId: string;
  pecaTitulo: string;
  valor: string;
  moeda: string;
  endereco: string | null;
  /** Link de rastreio, quando o atelie ja despachou. */
  rastreio?: string | null;
  autoRefresh: boolean;
}

function moeda(valor: number, codigo: string): string {
  const simbolo = codigo === 'brl' ? 'R$ ' : codigo === 'eur' ? '€' : '$';
  const numero = (valor / 100).toLocaleString(codigo === 'brl' ? 'pt-BR' : 'en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${simbolo}${numero} ${codigo.toUpperCase()}`;
}

function enderecoLegivel(bruto: string | null): string | null {
  if (!bruto) return null;
  try {
    const dados = JSON.parse(bruto) as Record<string, string | null>;
    const partes = [
      dados.name,
      [dados.line1, dados.line2].filter(Boolean).join(', '),
      dados.city,
      [dados.state, dados.postal_code].filter(Boolean).join(' — '),
      dados.country,
    ].filter(Boolean);
    return partes.length > 0 ? partes.join('\n') : null;
  } catch {
    return null;
  }
}

function pagina(v: OrderView): string {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Pedido ${v.pedidoId} — Ashar Flutes</title>
${SITE_HEAD}
<style>${STYLE}</style>
${v.autoRefresh ? '<meta http-equiv="refresh" content="6">' : ''}
</head>
<body>
${SITE_HEADER_HTML}
<main>
  <div class="card">
    <span class="marca">Ashar Flutes · Atelier</span>
    <span class="estado ${v.estadoClasse}">${v.estado}</span>
    <h1>${v.titulo}</h1>
    <p>${v.mensagem}</p>
    <p>${v.detalhe}</p>
    <dl>
      <dt>Pedido</dt><dd><code>${v.pedidoId}</code></dd>
      <dt>Peça</dt><dd>Opus #${v.pecaId}${v.pecaTitulo ? ` — ${v.pecaTitulo}` : ''}</dd>
      <dt>Valor</dt><dd>${v.valor}</dd>
      ${v.endereco ? `<dt>Endereço de entrega</dt><dd class="endereco">${v.endereco}</dd>` : ''}
${v.rastreio ? `<dt>Rastreio</dt><dd><a href="${v.rastreio}" target="_blank" rel="noopener">acompanhar a entrega</a></dd>` : ''}
    </dl>
    <a class="botao" href="/">Voltar à coleção</a>
    <p class="rodape">Dúvidas sobre o envio e a alfândega? Fale com o ateliê pelo e-mail ou WhatsApp indicados no site.</p>
  </div>
</main>
</body>
</html>`;
}

function paginaErro(titulo: string, mensagem: string, detalhe: string): string {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${titulo} — Ashar Flutes</title>
${SITE_HEAD}
<style>${STYLE}</style>
</head>
<body>
${SITE_HEADER_HTML}
<main>
  <div class="card">
    <span class="marca">Ashar Flutes · Atelier</span>
    <span class="estado erro">atenção</span>
    <h1>${titulo}</h1>
    <div class="erro-box">
      <p>${mensagem}</p>
      ${detalhe ? `<p>${detalhe}</p>` : ''}
    </div>
    <a class="botao" href="/">Voltar à coleção</a>
    <p class="rodape">Se você já efetuou um pagamento, escreva para o ateliê com o número do pedido e o endereço de e-mail usado na compra.</p>
  </div>
</main>
</body>
</html>`;
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const orderId = (url.searchParams.get('order') ?? '').trim();
  const cancelado = url.searchParams.get('cancelado') === '1';

  if (!orderId || !ORDER_ID_RE.test(orderId)) {
    return new Response(
      paginaErro(
        'Pedido não identificado',
        'Este endereço de retorno não informa qual pedido consultar.',
        'Abra o link completo que o site gerou após o pagamento, ou fale com o ateliê.',
      ),
      { status: 400, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' } },
    );
  }

  const order = await getOrder(env.DB, orderId);
  if (!order) {
    return new Response(
      paginaErro(
        'Pedido não encontrado',
        'Não localizamos este pedido no sistema.',
        'Confira o código ou escreva para o ateliê com o e-mail usado na compra.',
      ),
      { status: 404, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' } },
    );
  }

  const piece = await getPiece(env.DB, order.piece_id);
  const valor = moeda(order.amount, order.currency);
  const endereco = enderecoLegivel(order.shipping_address ?? null);
  const rastreio = order.tracking_url ?? null;

  let estado: OrderView;
  switch (order.status) {
    case 'paid':
      estado = {
        titulo: 'Pagamento confirmado',
        estado: 'pago',
        estadoClasse: 'ok',
        mensagem:
          'Recebemos o seu pagamento. A peça foi reservada para você e sai do acervo — é única.',
        detalhe: 'Falamos em breve sobre envio, alfândega e o número de rastreio.',
        pedidoId: order.id,
        pecaId: order.piece_id,
        pecaTitulo: piece?.title_pt ?? '',
        valor,
        moeda: order.currency,
        endereco,
        rastreio,
        autoRefresh: false,
      };
      break;
    case 'paid_pending_review':
      estado = {
        titulo: 'Pagamento recebido',
        estado: 'em conferência',
        estadoClasse: 'pend',
        mensagem:
          'O pagamento entrou, mas a peça não está mais reservada por este pedido. O ateliê está conferindo e entrará em contato.',
        detalhe: 'Não é preciso pagar de novo.',
        pedidoId: order.id,
        pecaId: order.piece_id,
        pecaTitulo: piece?.title_pt ?? '',
        valor,
        moeda: order.currency,
        endereco,
        rastreio,
        autoRefresh: false,
      };
      break;
    case 'refunded':
      estado = {
        titulo: 'Pagamento estornado',
        estado: 'estornado',
        estadoClasse: 'erro',
        mensagem: 'O pagamento foi devolvido integralmente.',
        detalhe: 'Se a devolução não aparecer na fatura em alguns dias, fale com o seu banco.',
        pedidoId: order.id,
        pecaId: order.piece_id,
        pecaTitulo: piece?.title_pt ?? '',
        valor,
        moeda: order.currency,
        endereco,
        rastreio,
        autoRefresh: false,
      };
      break;
    case 'expired':
      estado = {
        titulo: cancelado ? 'Pagamento cancelado' : 'Não concluímos o pagamento',
        estado: cancelado ? 'cancelado' : 'não concluído',
        estadoClasse: 'erro',
        mensagem: cancelado
          ? 'Você cancelou o pagamento e nada foi cobrado. A peça continua no acervo.'
          : 'A sessão de pagamento expirou sem confirmação e a peça voltou ao acervo. Nada foi cobrado.',
        detalhe: 'Se quiser, é só tentar de novo pela coleção.',
        pedidoId: order.id,
        pecaId: order.piece_id,
        pecaTitulo: piece?.title_pt ?? '',
        valor,
        moeda: order.currency,
        endereco,
        rastreio,
        autoRefresh: false,
      };
      break;
    default:
      estado = {
        titulo: 'Pagamento em andamento',
        estado: 'processando',
        estadoClasse: 'pend',
        mensagem:
          'Estamos aguardando a confirmação do pagamento. Esta página se atualiza sozinha.',
        detalhe: 'Se você acabou de pagar, pode levar alguns segundos.',
        pedidoId: order.id,
        pecaId: order.piece_id,
        pecaTitulo: piece?.title_pt ?? '',
        valor,
        moeda: order.currency,
        endereco,
        rastreio,
        autoRefresh: true,
      };
      break;
  }

  return new Response(pagina(estado), {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex, nofollow',
      'referrer-policy': 'no-referrer',
    },
  });
};
