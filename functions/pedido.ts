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

const ORDER_ID_RE = /^ASHAR-\d{3}-[A-Z0-9]{1,16}$/;

const STYLE = `
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; background: #0e0e0e; color: #e8e2d6;
         font: 16px/1.6 system-ui, -apple-system, sans-serif;
         display: flex; align-items: center; justify-content: center; padding: 2rem 1rem; }
  main { width: min(44rem, 100%); }
  .card { background: #1a1917; border: 1px solid #2e2b27; border-radius: 18px; padding: 2.2rem; }
  .marca { font-size: .72rem; letter-spacing: .3em; text-transform: uppercase; color: #d9a95c; }
  h1 { font-family: Georgia, 'Times New Roman', serif; font-weight: 400; font-size: 1.7rem;
       margin: .6rem 0 1rem; color: #f3ede1; }
  .estado { display: inline-block; padding: .35rem .8rem; border-radius: 999px; font-size: .72rem;
            letter-spacing: .14em; text-transform: uppercase; border: 1px solid; margin-bottom: .4rem; }
  .ok { color: #8fd0a0; border-color: #2f5a3c; background: #14251a; }
  .pend { color: #e6c98a; border-color: #5a4a2a; background: #241f14; }
  .erro { color: #e88b7d; border-color: #5a2f2a; background: #251716; }
  p { color: #b9b2a4; font-size: .95rem; margin: .6rem 0; }
  dl { display: grid; grid-template-columns: 9rem 1fr; gap: .5rem 1rem; margin: 1.6rem 0 0;
       padding-top: 1.4rem; border-top: 1px solid #2e2b27; font-size: .9rem; }
  dt { color: #8a8377; }
  dd { margin: 0; color: #e8e2d6; }
  .endereco { white-space: pre-line; }
  a.botao { display: inline-block; margin-top: 1.6rem; padding: .7rem 1.2rem; border-radius: 10px;
            background: #d9a95c; color: #17150f; text-decoration: none; font-weight: 600; font-size: .85rem;
            letter-spacing: .06em; text-transform: uppercase; }
  .rodape { margin-top: 1.4rem; font-size: .8rem; color: #7d776b; }
  .erro-box { border-left: 3px solid #8a4438; padding: .8rem 1rem; background: #1d1615; border-radius: 0 8px 8px 0; }
  code { background: #232120; padding: .1rem .4rem; border-radius: 5px; font-size: .85em; color: #e8c98a; }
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
<style>${STYLE}</style>
${v.autoRefresh ? '<meta http-equiv="refresh" content="6">' : ''}
</head>
<body>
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
<style>${STYLE}</style>
</head>
<body>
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
