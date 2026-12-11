/**
 * Exportacao de pedido para o Bling — Onda 4.2 (2026-12-11).
 *
 * Escopo: **contato + pedido de venda + parcelas (pagamento)**. Nao gera nota
 * fiscal — o atelie emite no painel do Bling.
 *
 * Decisoes que valem registro:
 *
 * 1. **Valor em BRL sem spread** (`orders.amount_base_brl`), gravado no checkout.
 *    Nao se recalcula aqui: cambio e spread mudam, e o pedido do Bling tem que
 *    valer o que valia no dia da venda.
 * 2. **Contato estrangeiro sem documento**: `tipo: "E"`, `numeroDocumento` vazio
 *    e `pais.nome`. Sem isso o Bling nao aceita o pedido internacional.
 * 3. **Idempotencia**: `orders.bling_order_id` preenchido encerra o assunto. Sem
 *    essa marca, um clique duplo criaria dois pedidos no ERP.
 * 4. **Forma de pagamento por adquirente**: Stripe -> `stripeCartao`; Asaas com
 *    `payment_method = 'pix'` -> `asaasPix`; Asaas cartao -> `asaasCartao`. Se o
 *    metodo nao foi registrado, a exportacao **para e explica** — melhor pendente
 *    do que gravar a forma errada no financeiro.
 * 5. **Item pelo SKU**: `itens[].codigo` = `pieces.sku`, com o id da peca como
 *    fallback. E' o que liga o pedido ao produto ja cadastrado (NCM, origem).
 */

import type { Env } from './env';
import { blingConfigurado, blingFetch, lerAutoExport, lerDestino } from './bling';
import { getOrder, getPiece, setBlingContact, setBlingExport, type OrderRow } from './db';

/** Nome do pais para o contato estrangeiro (a API pede o nome, nao o codigo). */
const PAISES: Record<string, string> = {
  BR: 'Brasil',
  US: 'Estados Unidos',
  CA: 'Canadá',
  MX: 'México',
  AR: 'Argentina',
  CL: 'Chile',
  CO: 'Colômbia',
  PE: 'Peru',
  PT: 'Portugal',
  ES: 'Espanha',
  FR: 'França',
  IT: 'Itália',
  DE: 'Alemanha',
  GB: 'Reino Unido',
  IE: 'Irlanda',
  NL: 'Países Baixos',
  BE: 'Bélgica',
  CH: 'Suíça',
  AT: 'Áustria',
  DK: 'Dinamarca',
  SE: 'Suécia',
  NO: 'Noruega',
  FI: 'Finlândia',
  AU: 'Austrália',
  NZ: 'Nova Zelândia',
  JP: 'Japão',
  KR: 'Coreia do Sul',
  SG: 'Singapura',
  AE: 'Emirados Árabes Unidos',
  ZA: 'África do Sul',
};

interface Endereco {
  line1?: string;
  line2?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
  postal_code?: string;
  country?: string;
  name?: string;
}

export interface ResultadoExportacao {
  ok: boolean;
  /** O pedido ja estava exportado (idempotencia). */
  jaExportado?: boolean;
  blingPedidoId?: number | null;
  blingContatoId?: number | null;
  erro?: string;
}

/** Le um endereco JSON do pedido sem estourar em conteudo invalido. */
function lerEndereco(bruto: string | null | undefined): Endereco | null {
  if (!bruto) return null;
  try {
    const valor = JSON.parse(bruto) as Endereco;
    return valor && typeof valor === 'object' ? valor : null;
  } catch {
    return null;
  }
}

/** Telefone so com digitos; o Bling nao quer "+55 21 ...". */
function soDigitos(valor: string | null | undefined): string {
  return String(valor ?? '').replace(/\D/g, '');
}

/** CPF (11) ou CNPJ (14) decidem pessoa fisica ou juridica. */
function tipoPessoa(order: OrderRow): 'F' | 'J' | 'E' {
  if (order.currency !== 'brl') return 'E';
  return soDigitos(order.buyer_document).length === 14 ? 'J' : 'F';
}

function montarContato(order: OrderRow) {
  const endereco = lerEndereco(order.shipping_address);
  const pais = String(endereco?.country ?? 'BR').toUpperCase();
  const tipo = tipoPessoa(order);
  const documento = tipo === 'E' ? '' : soDigitos(order.buyer_document);

  return {
    nome: order.customer_name?.trim() || 'Cliente Ashar Flutes',
    // `situacao` e' obrigatorio no ContatosDadosBaseDTO (A = ativo). Sem ele o
    // Bling recusa com a mensagem generica "problemas em sua validacao".
    situacao: 'A',
    tipo,
    numeroDocumento: documento,
    email: order.customer_email ?? undefined,
    telefone: soDigitos(order.customer_phone) || undefined,
    endereco: endereco
      ? {
          geral: {
            endereco: endereco.line1 ?? undefined,
            complemento: endereco.line2 ?? undefined,
            bairro: endereco.neighborhood ?? undefined,
            cep: soDigitos(endereco.postal_code) || undefined,
            municipio: endereco.city ?? undefined,
            uf: endereco.state ?? undefined,
          },
        }
      : undefined,
    pais: tipo === 'E' ? { nome: PAISES[pais] ?? pais } : undefined,
  };
}

/** Data (AAAA-MM-DD) do dia do pagamento. */
function dataDoPedido(order: OrderRow): string {
  return new Date(order.created_at).toISOString().slice(0, 10);
}

/**
 * Exporta sozinho quando o interruptor esta ligado (Onda C).
 *
 * Chamada pelo webhook de pagamento via `waitUntil`: a resposta ao gateway nao
 * espera o Bling. Nunca lanca — o erro fica gravado em `bling_export_error` e
 * o botao manual continua disponivel.
 */
export async function exportarSeAutomatico(env: Env, orderId: string): Promise<void> {
  try {
    if (!blingConfigurado(env)) return;
    if (!(await lerAutoExport(env.DB))) return;
    await exportarPedido(env, orderId);
  } catch (erro) {
    try {
      await setBlingExport(env.DB, orderId, { erro: `exportacao automatica falhou: ${String(erro).slice(0, 200)}` });
    } catch {
      /* nada mais a fazer */
    }
  }
}

/**
 * Exporta um pedido pago. Nunca lanca: devolve o resultado e grava o erro no
 * pedido, para o painel mostrar o que aconteceu.
 */
export async function exportarPedido(env: Env, orderId: string): Promise<ResultadoExportacao> {
  const order = await getOrder(env.DB, orderId);
  if (!order) return { ok: false, erro: 'pedido nao encontrado' };

  if (order.bling_order_id) {
    return { ok: true, jaExportado: true, blingPedidoId: order.bling_order_id, blingContatoId: order.bling_contact_id ?? null };
  }

  if (order.status !== 'paid') {
    const motivo =
      order.status === 'paid_pending_review'
        ? 'pagamento em conferencia: decida no painel antes de exportar'
        : `pedido com status "${order.status}" nao deve ser exportado`;
    return { ok: false, erro: motivo };
  }

  const piece = await getPiece(env.DB, order.piece_id);
  if (!piece) return { ok: false, erro: 'peca do pedido nao encontrada' };

  const destino = await lerDestino(env.DB);

  // Forma de pagamento: cada adquirente tem a sua no Bling.
  let formaId: number | null = null;
  if (order.gateway === 'stripe') {
    formaId = destino.stripeCartao;
  } else if (order.gateway === 'asaas') {
    if (!order.payment_method) {
      const erro = 'metodo de pagamento nao registrado (PIX ou cartao) — confira antes de exportar';
      await setBlingExport(env.DB, orderId, { erro });
      return { ok: false, erro };
    }
    formaId = order.payment_method === 'pix' ? destino.asaasPix : destino.asaasCartao;
  }

  if (!formaId) {
    const erro = 'forma de pagamento do Bling nao configurada para este gateway — preencha os ids no painel';
    await setBlingExport(env.DB, orderId, { erro });
    return { ok: false, erro };
  }

  // 1. Contato: reaproveita o id ja gravado; senao tenta criar e, se ja existir,
  //    busca pelo documento.
  let contatoId = order.bling_contact_id ?? null;
  if (!contatoId) {
    const criado = await blingFetch(env, env.DB, '/contatos', {
      method: 'POST',
      body: JSON.stringify(montarContato(order)),
    });
    contatoId = (criado.data as { data?: { id?: number } } | null)?.data?.id ?? null;

    if (!criado.ok || !contatoId) {
      const documento = soDigitos(order.buyer_document);
      if (documento) {
        const busca = await blingFetch(env, env.DB, `/contatos?numeroDocumento=${documento}&pagina=1&limite=1`);
        const achado = (busca.data as { data?: { id?: number }[] } | null)?.data?.[0]?.id ?? null;
        if (achado) {
          contatoId = achado;
        }
      }
      if (!contatoId) {
        const erro = `contato nao criado no Bling: ${criado.error ?? 'sem id na resposta'}`;
        await setBlingExport(env.DB, orderId, { erro });
        return { ok: false, erro };
      }
    }
  }

  // O contato existe a partir daqui: grava antes de tentar o pedido, para uma
  // falha nao gerar contato duplicado na proxima tentativa.
  await setBlingContact(env.DB, orderId, contatoId);

  // 2. Pedido de venda.
  const valorBrl = ((order.amount_base_brl ?? order.amount) / 100).toFixed(2);
  const data = dataDoPedido(order);
  const caut = order.payment_intent || order.gateway_ref || order.id;
  const moeda = order.currency.toUpperCase();
  const valorCobrado = (order.amount / 100).toFixed(2);

  // O item precisa apontar para o **produto** do Bling quando ele ja existe.
  // Mandar so `codigo` faz o Bling tentar cadastrar um item novo e recusar com
  // "Codigo dos itens a serem cadastrados ja existem" (code 27) — foi o erro do
  // primeiro teste real.
  // A exportacao **nunca** cria produto no Bling. Sem SKU vinculado nao ha como
  // achar o produto, e mandar `codigo` faria o Bling tentar cadastrar um item
  // novo (foi o erro 27 do primeiro teste). Entao: sem produto, para aqui.
  const sku = (piece.sku ?? '').trim();
  if (!sku) {
    const erro = `a peca #${piece.id} nao tem SKU: preencha com o codigo do produto no Bling antes de exportar`;
    await setBlingExport(env.DB, orderId, { erro });
    return { ok: false, erro };
  }

  let produtoId: number | null = null;
  if (sku) {
    // `criterio=5` inclui inativos/excluidos: o produto pode estar fora de linha
    // e ainda assim ser o dono do codigo.
    const busca = await blingFetch(
      env,
      env.DB,
      `/produtos?codigos[]=${encodeURIComponent(sku)}&criterio=5&pagina=1&limite=1`,
    );
    if (!busca.ok) {
      const motivo = /privileges|permission/i.test(busca.error ?? '')
        ? 'o aplicativo nao tem o escopo de Produtos no Bling'
        : (busca.error ?? 'falha ao consultar o produto');
      const erro = `nao foi possivel buscar o produto ${sku}: ${motivo}. ` +
        `Adicione o escopo de Produtos ao aplicativo e reconecte. A exportacao nao cria produto: sem o vinculo, o pedido nao e' enviado.`;
      await setBlingExport(env.DB, orderId, { erro });
      return { ok: false, erro };
    }
    produtoId = (busca.data as { data?: { id?: number }[] } | null)?.data?.[0]?.id ?? null;
    if (!produtoId) {
      const erro = `o SKU ${sku} da peca nao existe no Bling — confira o codigo do produto antes de exportar`;
      await setBlingExport(env.DB, orderId, { erro });
      return { ok: false, erro };
    }
  }

  const item = {
    descricao: `${piece.title_pt} — Opus #${piece.id}`,
    quantidade: 1,
    valor: Number(valorBrl),
    unidade: 'UN',
    // Sempre pelo produto: o `codigo` sozinho faz o Bling cadastrar item novo.
    produto: { id: produtoId },
  };

  const corpo = {
    numeroLoja: order.id,
    data,
    contato: { id: contatoId },
    ...(destino.lojaId ? { loja: { id: destino.lojaId } } : {}),
    itens: [item],
    parcelas: [
      {
        dataVencimento: data,
        valor: Number(valorBrl),
        formaPagamento: { id: formaId },
        caut,
        observacoes: `Pago em ${moeda} ${valorCobrado} via ${order.gateway}`,
      },
    ],
    transporte: { fretePorConta: 0, frete: 0 },
    observacoes:
      `Pedido ${order.id} do site Ashar Flutes. ` +
      `Pago em ${moeda} ${valorCobrado} via ${order.gateway} (${order.payment_method ?? 'cartao'}). ` +
      `Preco base BRL ${valorBrl} (sem o spread do cambio). Frete gratis (DDU).`,
    observacoesInternas: `Ashar Flutes — pedido do site ${order.id}`,
  };

  const criado = await blingFetch(env, env.DB, '/pedidos/vendas', {
    method: 'POST',
    body: JSON.stringify(corpo),
  });

  if (!criado.ok) {
    const erro = `pedido nao criado no Bling: ${criado.error ?? `HTTP ${criado.status}`}`;
    await setBlingExport(env.DB, orderId, { erro });
    return { ok: false, erro };
  }

  const pedidoBlingId = (criado.data as { data?: { id?: number } } | null)?.data?.id ?? null;
  if (!pedidoBlingId) {
    const erro = 'o Bling aceitou o pedido mas nao devolveu o id';
    await setBlingExport(env.DB, orderId, { erro });
    return { ok: false, erro };
  }

  await setBlingExport(env.DB, orderId, { pedidoId: pedidoBlingId, contatoId });
  return { ok: true, blingPedidoId: pedidoBlingId, blingContatoId: contatoId };
}
