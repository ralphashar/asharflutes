/**
 * Acesso ao D1 — Onda 1' (2026-12-09).
 *
 * Regras que vivem aqui:
 *   - a reserva de uma peca e uma unica instrucao `UPDATE ... WHERE status =
 *     'available'`, que o SQLite executa de forma atomica: dois compradores
 *     simultaneos nao passam juntos;
 *   - reserva vencida volta a ficar disponivel na leitura do catalogo, sem
 *     depender de agendador.
 */

export const PIECE_STATUSES = ['available', 'reserved', 'sold', 'hidden'] as const;
export type PieceStatus = (typeof PIECE_STATUSES)[number];

/**
 * Formato do numero da peca (`pieces.id`): 3 ou 4 digitos, com zeros a esquerda
 * quando o atelie usa numeracao de 3 (ex.: `042`).
 *
 * Fica aqui porque a regra aparecia copiada em cada rota de compra e duas delas
 * ficaram com `^\d{3}$` fixo: a peca 1300 existia no catalogo, aparecia na
 * vitrine e era recusada no checkout com "Peça não informada".
 */
export const PIECE_ID_RE = /^\d{3,4}$/;

/** Status que o painel pode definir manualmente (reserva e interna). */
export const ADMIN_STATUSES = ['available', 'sold', 'hidden'] as const;

export interface PieceRow {
  id: string;
  type: string;
  type_label: string;
  status: PieceStatus;
  price_brl: number;
  title_pt: string;
  title_en: string | null;
  title_fr: string | null;
  title_es: string | null;
  title_it: string | null;
  desc_pt: string;
  desc_en: string | null;
  desc_fr: string | null;
  desc_es: string | null;
  desc_it: string | null;
  length: string | null;
  tuning: string | null;
  video_key: string | null;
  /** Imagem de capa: um frame do video (imagem de espera e og:image). */
  poster_key: string | null;
  /** Foto para o feed do Google Merchant (nao aparece na pagina). */
  photo_key: string | null;
  /** Codigo do produto no Bling (mesmo `codigo` do item do pedido). */
  sku: string | null;
  reserved_until: number | null;
  order_id: string | null;
  created_at: number;
  updated_at: number;
}

export interface OrderRow {
  id: string;
  piece_id: string;
  currency: string;
  amount: number;
  gateway: string;
  gateway_ref: string | null;
  status: string;
  expires_at: number;
  created_at: number;
  payment_intent?: string | null;
  customer_email?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  shipping_address?: string | null;
  billing_address?: string | null;
  /** Epoch ms do envio do aviso de venda por e-mail. */
  notified_at?: number | null;
  /** Ultimo erro do aviso de venda, quando o envio falhou. */
  notified_error?: string | null;
  /** Idioma escolhido pelo comprador (pt, en, fr, es, it). */
  lang?: string | null;
  /** Valor em BRL sem o spread, gravado no checkout (centavos). */
  amount_base_brl?: number | null;
  /** CPF/CNPJ da venda nacional (NULL na venda internacional). */
  buyer_document?: string | null;
  /** Metodo do pagamento: 'pix' | 'cartao' (gravado no webhook). */
  payment_method?: string | null;
  /** Id do contato no Bling (exportacao). */
  bling_contact_id?: number | null;
  /** Id do pedido no Bling (idempotencia da exportacao). */
  bling_order_id?: number | null;
  /** Epoch ms da exportacao bem-sucedida. */
  bling_exported_at?: number | null;
  /** Ultimo erro da exportacao, quando falhou. */
  bling_export_error?: string | null;
  /** Link completo de rastreio (o painel monta a partir do codigo). */
  tracking_url?: string | null;
  /** Epoch ms em que o envio foi marcado. */
  shipped_at?: number | null;
  /** Epoch ms do e-mail de rastreio ao comprador. */
  shipped_notified_at?: number | null;
  /** Ultimo erro do e-mail de rastreio. */
  shipped_notified_error?: string | null;
  /** Epoch ms do envio da confirmacao ao comprador. */
  buyer_notified_at?: number | null;
  /** Ultimo erro do e-mail ao comprador. */
  buyer_notified_error?: string | null;
}

const PIECE_COLUMNS =
  'id, type, type_label, status, price_brl, title_pt, title_en, title_fr, title_es, title_it, ' +
  'desc_pt, desc_en, desc_fr, desc_es, desc_it, length, tuning, video_key, poster_key, photo_key, sku, ' +
  'reserved_until, order_id, created_at, updated_at';

export async function getSetting(db: D1Database, key: string, fallback: string): Promise<string> {
  const row = await db.prepare('SELECT value FROM settings WHERE key = ?1').bind(key).first<{ value: string }>();
  return row?.value ?? fallback;
}

export async function setSetting(db: D1Database, key: string, value: string): Promise<void> {
  await db
    .prepare('INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = excluded.value')
    .bind(key, value)
    .run();
}

/** Pecas visiveis no site: tudo menos `hidden`. */
export async function listPublicPieces(db: D1Database): Promise<PieceRow[]> {
  const { results } = await db
    .prepare(`SELECT ${PIECE_COLUMNS} FROM pieces WHERE status != 'hidden' ORDER BY id ASC`)
    .all<PieceRow>();
  return results ?? [];
}

/** Todas as pecas, inclusive ocultas (uso do painel). */
export async function listAllPieces(db: D1Database): Promise<PieceRow[]> {
  const { results } = await db.prepare(`SELECT ${PIECE_COLUMNS} FROM pieces ORDER BY id ASC`).all<PieceRow>();
  return results ?? [];
}

export async function getPiece(db: D1Database, id: string): Promise<PieceRow | null> {
  return (await db.prepare(`SELECT ${PIECE_COLUMNS} FROM pieces WHERE id = ?1`).bind(id).first<PieceRow>()) ?? null;
}

/**
 * Devolve as reservas vencidas ao estado disponivel e marca os pedidos
 * pendentes como expirados. As duas instrucoes vao em um unico lote, que o D1
 * executa como transacao.
 */
export async function releaseExpiredReservations(db: D1Database, nowMs: number): Promise<void> {
  await db.batch([
    db
      .prepare("UPDATE orders SET status = 'expired' WHERE status = 'pending' AND expires_at < ?1")
      .bind(nowMs),
    db
      .prepare(
        "UPDATE pieces SET status = 'available', reserved_until = NULL, order_id = NULL, updated_at = ?1 " +
          "WHERE status = 'reserved' AND reserved_until IS NOT NULL AND reserved_until < ?1",
      )
      .bind(nowMs),
  ]);
}

/**
 * Reserva atomica: so devolve `true` para quem conseguir marcar a peca.
 * `changes` maior que zero significa que a peca estava disponivel naquele
 * instante e agora pertence a este pedido.
 */
export async function reservePiece(
  db: D1Database,
  pieceId: string,
  orderId: string,
  untilMs: number,
  nowMs: number,
): Promise<boolean> {
  const result = await db
    .prepare(
      "UPDATE pieces SET status = 'reserved', reserved_until = ?1, order_id = ?2, updated_at = ?3 " +
        "WHERE id = ?4 AND status = 'available'",
    )
    .bind(untilMs, orderId, nowMs, pieceId)
    .run();
  return (result.meta?.changes ?? 0) > 0;
}

/**
 * Devolve a peca ao estado disponivel, mas so se a reserva ainda for a deste
 * pedido. Usado quando a criacao da sessao de pagamento falha e quando a
 * sessao expira sem pagamento.
 */
export async function releaseReservation(
  db: D1Database,
  pieceId: string,
  orderId: string,
  nowMs: number,
): Promise<boolean> {
  const result = await db
    .prepare(
      "UPDATE pieces SET status = 'available', reserved_until = NULL, order_id = NULL, updated_at = ?1 " +
        "WHERE id = ?2 AND status = 'reserved' AND order_id = ?3",
    )
    .bind(nowMs, pieceId, orderId)
    .run();
  return (result.meta?.changes ?? 0) > 0;
}

/**
 * Conclui a venda: so marca `sold` se a peca ainda estiver reservada por este
 * pedido. Devolve `false` quando a reserva ja expirou ou pertence a outro
 * pedido — nesse caso o pagamento precisa ser estornado.
 */
export async function confirmSale(
  db: D1Database,
  pieceId: string,
  orderId: string,
  nowMs: number,
): Promise<boolean> {
  const result = await db
    .prepare(
      "UPDATE pieces SET status = 'sold', reserved_until = NULL, order_id = NULL, updated_at = ?1 " +
        "WHERE id = ?2 AND status = 'reserved' AND order_id = ?3",
    )
    .bind(nowMs, pieceId, orderId)
    .run();
  return (result.meta?.changes ?? 0) > 0;
}

export async function insertOrder(
  db: D1Database,
  order: {
    id: string;
    pieceId: string;
    currency: string;
    amount: number;
    gateway: string;
    expiresAt: number;
    now: number;
    /** Idioma escolhido pelo comprador (pt, en, fr, es, it). */
    lang?: string | null;
    /** Valor em BRL sem spread; default = amount (venda em BRL). */
    amountBaseBrl?: number | null;
  },
): Promise<void> {
  await db
    .prepare(
      'INSERT INTO orders (id, piece_id, currency, amount, amount_base_brl, gateway, gateway_ref, status, expires_at, created_at, lang) ' +
        "VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL, 'pending', ?7, ?8, ?9)",
    )
    .bind(
      order.id,
      order.pieceId,
      order.currency,
      order.amount,
      order.amountBaseBrl ?? order.amount,
      order.gateway,
      order.expiresAt,
      order.now,
      order.lang ?? null,
    )
    .run();
}

export async function setOrderGatewayRef(db: D1Database, orderId: string, gatewayRef: string): Promise<void> {
  await db.prepare('UPDATE orders SET gateway_ref = ?1 WHERE id = ?2').bind(gatewayRef, orderId).run();
}

export async function markOrder(
  db: D1Database,
  orderId: string,
  status: string,
  paymentIntent?: string | null,
): Promise<void> {
  if (paymentIntent === undefined) {
    await db.prepare('UPDATE orders SET status = ?2 WHERE id = ?1').bind(orderId, status).run();
    return;
  }
  await db
    .prepare('UPDATE orders SET status = ?2, payment_intent = ?3 WHERE id = ?1')
    .bind(orderId, status, paymentIntent)
    .run();
}

/**
 * Reivindica um evento de webhook para processamento.
 *
 * Antes bastava saber se o evento era novo, e o registro acontecia **antes** do
 * processamento: se o processamento falhasse, a resposta continuava 200, o
 * gateway considerava entregue e o reenvio caia como duplicado. Agora o evento e
 * reivindicado no inicio e so vira "processado" no fim (`finishWebhookEvent`):
 *
 *   * `processar`    -> e' a primeira vez, ou a tentativa anterior falhou;
 *   * `jaProcessado` -> concluiu com sucesso antes; responder 2xx e ignorar.
 *
 * A reivindicacao continua sendo o `INSERT OR IGNORE`: dois envios simultaneos
 * do mesmo evento nao criam linhas diferentes.
 */
export interface WebhookClaim {
  /** Primeira chegada deste evento. */
  novo: boolean;
  /** Ja foi processado com sucesso (ver `processed_at`). */
  jaProcessado: boolean;
}

export async function claimWebhookEvent(
  db: D1Database,
  eventId: string,
  provider: string,
  type: string | null,
  payload: string | null,
  nowMs: number,
): Promise<WebhookClaim> {
  const inseriu = await db
    .prepare(
      'INSERT OR IGNORE INTO webhook_events (id, provider, type, payload, received_at) VALUES (?1, ?2, ?3, ?4, ?5)',
    )
    .bind(eventId, provider, type, payload, nowMs)
    .run();

  const row = await db
    .prepare('SELECT processed_at FROM webhook_events WHERE id = ?1')
    .bind(eventId)
    .first<{ processed_at: number | null }>();

  return {
    novo: (inseriu.meta?.changes ?? 0) > 0,
    jaProcessado: row?.processed_at != null,
  };
}

/**
 * Fecha o evento de webhook.
 *
 * Sem `erro`: marca como processado (reenvio passa a ser duplicado).
 * Com `erro`: registra a falha e deixa `processed_at` nulo **de proposito** —
 * e' o que permite o reenvio do gateway reprocessar em vez de ser descartado.
 */
export async function finishWebhookEvent(
  db: D1Database,
  eventId: string,
  nowMs: number,
  erro?: string | null,
): Promise<void> {
  if (erro) {
    await db
      .prepare('UPDATE webhook_events SET attempts = attempts + 1, last_error = ?2 WHERE id = ?1')
      .bind(eventId, erro.slice(0, 500))
      .run();
    return;
  }

  await db
    .prepare(
      'UPDATE webhook_events SET attempts = attempts + 1, processed_at = ?2, last_error = NULL WHERE id = ?1',
    )
    .bind(eventId, nowMs)
    .run();
}

/**
 * Grava o CPF/CNPJ da venda nacional.
 *
 * O checkout BRL ja enviava o documento ao Asaas, mas nao o guardava. Sem ele o
 * contato do Bling (e a nota, depois) fica sem identificacao. Nao sobrescreve com
 * vazio: um reenvio do formulario sem o campo nao pode apagar o que ja existe.
 */
export async function setOrderDocument(db: D1Database, orderId: string, documento: string | null): Promise<void> {
  if (!documento) return;
  await db
    .prepare('UPDATE orders SET buyer_document = ?2 WHERE id = ?1')
    .bind(orderId, documento)
    .run();
}

/** Metodo real do pagamento (o Asaas so informa no webhook). */
export async function setOrderPaymentMethod(
  db: D1Database,
  orderId: string,
  metodo: string | null,
): Promise<void> {
  if (!metodo) return;
  await db.prepare('UPDATE orders SET payment_method = ?2 WHERE id = ?1').bind(orderId, metodo).run();
}

/**
 * Grava o contato ja criado no Bling.
 *
 * Feito em passo separado (e nao so no sucesso do pedido) para que uma falha na
 * criacao do pedido nao faca a proxima tentativa criar **outro** contato — o
 * Bling aceita, e o atelie acabaria com contatos duplicados.
 */
export async function setBlingContact(db: D1Database, orderId: string, contatoId: number): Promise<void> {
  await db
    .prepare('UPDATE orders SET bling_contact_id = ?2 WHERE id = ?1')
    .bind(orderId, contatoId)
    .run();
}

/** Marca uma tentativa de exportacao ao Bling (sucesso ou erro). */
export async function setBlingExport(
  db: D1Database,
  orderId: string,
  dados: { contatoId?: number | null; pedidoId?: number | null; erro?: string | null },
): Promise<void> {
  const agora = Date.now();
  if (dados.pedidoId) {
    await db
      .prepare(
        'UPDATE orders SET bling_order_id = ?2, bling_contact_id = COALESCE(?3, bling_contact_id), ' +
          'bling_exported_at = ?4, bling_export_error = NULL WHERE id = ?1',
      )
      .bind(orderId, dados.pedidoId, dados.contatoId ?? null, agora)
      .run();
    return;
  }
  await db
    .prepare('UPDATE orders SET bling_export_error = ?2 WHERE id = ?1')
    .bind(orderId, dados.erro ?? 'falha desconhecida')
    .run();
}

/** Grava o link de rastreio do pedido (o painel monta a URL antes de chamar). */
export async function setOrderTracking(db: D1Database, orderId: string, url: string | null): Promise<void> {
  await db.prepare('UPDATE orders SET tracking_url = ?2 WHERE id = ?1').bind(orderId, url).run();
}

/** Marca o envio (primeira vez) e limpa o erro de um envio anterior. */
export async function markOrderShipped(db: D1Database, orderId: string, agoraMs: number): Promise<void> {
  await db
    .prepare('UPDATE orders SET shipped_at = COALESCE(shipped_at, ?2), shipped_notified_error = NULL WHERE id = ?1')
    .bind(orderId, agoraMs)
    .run();
}

/** Registra o resultado do e-mail de rastreio (sucesso ou erro). */
export async function setShippedNotice(
  db: D1Database,
  orderId: string,
  resultado: { enviado: boolean; erro?: string | null },
): Promise<void> {
  if (resultado.enviado) {
    await db
      .prepare('UPDATE orders SET shipped_notified_at = ?2, shipped_notified_error = NULL WHERE id = ?1')
      .bind(orderId, Date.now())
      .run();
    return;
  }
  await db
    .prepare('UPDATE orders SET shipped_notified_error = ?2 WHERE id = ?1')
    .bind(orderId, resultado.erro ?? 'falha desconhecida')
    .run();
}

export async function getOrder(db: D1Database, orderId: string): Promise<OrderRow | null> {
  return (
    (await db
      .prepare(
        'SELECT id, piece_id, currency, amount, gateway, gateway_ref, status, expires_at, created_at, ' +
          'payment_intent, customer_email, customer_name, customer_phone, shipping_address, billing_address, ' +
          'notified_at, notified_error, lang, buyer_notified_at, buyer_notified_error, ' +
          'amount_base_brl, buyer_document, payment_method, bling_contact_id, bling_order_id, bling_exported_at, bling_export_error, ' +
          'tracking_url, shipped_at, shipped_notified_at, shipped_notified_error ' +
          'FROM orders WHERE id = ?1',
      )
      .bind(orderId)
      .first<OrderRow>()) ?? null
  );
}

/**
 * Pedidos ligados a um conjunto de pecas (usado pelo painel para mostrar o
 * estado do pedido de uma peca reservada).
 */
export async function getOrdersByIds(
  db: D1Database,
  ids: string[],
): Promise<Map<string, OrderRow>> {
  if (ids.length === 0) return new Map();
  const placeholders = ids.map(() => '?').join(',');
  const { results } = await db
    .prepare(
      'SELECT id, piece_id, currency, amount, gateway, gateway_ref, status, expires_at, created_at, ' +
        'payment_intent, customer_email, customer_name, customer_phone, shipping_address, billing_address ' +
        `FROM orders WHERE id IN (${placeholders})`,
    )
    .bind(...ids)
    .all<OrderRow>();
  const mapa = new Map<string, OrderRow>();
  for (const row of results ?? []) mapa.set(row.id, row);
  return mapa;
}

/**
 * Pedidos com os dados da peca (do mais novo para o mais antigo).
 *
 * O JOIN e LEFT: um pedido continua na lista mesmo que a peca tenha sido
 * apagada ou trocada de estado — o historico de venda nao pode sumir junto
 * com a peca.
 */
export interface OrderListRow extends OrderRow {
  piece_title: string | null;
  piece_type_label: string | null;
  piece_status: string | null;
  checkout_link: string | null;
  retorno: string | null;
}

export async function listOrders(db: D1Database, limit = 100): Promise<OrderListRow[]> {
  const { results } = await db
    .prepare(
      'SELECT o.id, o.piece_id, o.currency, o.amount, o.gateway, o.gateway_ref, o.status, o.expires_at, ' +
        'o.created_at, o.payment_intent, o.customer_email, o.customer_name, o.customer_phone, ' +
        'o.shipping_address, o.billing_address, o.checkout_link, o.retorno, o.notified_at, o.notified_error, ' +
        'o.lang, o.buyer_notified_at, o.buyer_notified_error, ' +
        'o.amount_base_brl, o.buyer_document, o.payment_method, o.bling_contact_id, o.bling_order_id, o.bling_exported_at, o.bling_export_error, ' +
        'o.tracking_url, o.shipped_at, o.shipped_notified_at, o.shipped_notified_error, ' +
        'p.title_pt AS piece_title, p.type_label AS piece_type_label, p.status AS piece_status ' +
        'FROM orders o LEFT JOIN pieces p ON p.id = o.piece_id ' +
        'ORDER BY o.created_at DESC LIMIT ?1',
    )
    .bind(limit)
    .all<OrderListRow>();
  return results ?? [];
}

/**
 * Registra o resultado do aviso de venda por e-mail.
 *
 * Sucesso: marca `notified_at` e limpa o erro. Falha: guarda o erro e
 * **preserva** um `notified_at` anterior (um aviso que ja saiu nao e
 * desfeito por uma tentativa posterior).
 */
export async function markOrderNotified(
  db: D1Database,
  orderId: string,
  nowMs: number | null,
  error: string | null,
): Promise<void> {
  if (error) {
    await db.prepare('UPDATE orders SET notified_error = ?2 WHERE id = ?1').bind(orderId, error).run();
    return;
  }
  await db
    .prepare('UPDATE orders SET notified_at = ?2, notified_error = NULL WHERE id = ?1')
    .bind(orderId, nowMs ?? Date.now())
    .run();
}

/**
 * Registra o resultado da confirmacao enviada ao comprador.
 * Mesma regra do aviso do atelie: sucesso marca o instante e limpa o erro;
 * falha guarda o erro e preserva um `buyer_notified_at` anterior.
 */
export async function markOrderBuyerNotified(
  db: D1Database,
  orderId: string,
  nowMs: number | null,
  error: string | null,
): Promise<void> {
  if (error) {
    await db
      .prepare('UPDATE orders SET buyer_notified_error = ?2 WHERE id = ?1')
      .bind(orderId, error)
      .run();
    return;
  }
  await db
    .prepare('UPDATE orders SET buyer_notified_at = ?2, buyer_notified_error = NULL WHERE id = ?1')
    .bind(orderId, nowMs ?? Date.now())
    .run();
}

/**
 * Devolve ao acervo uma peca que foi vendida por um pedido agora estornado.
 * So age em peca `sold`: peca reservada ou indisponivel nao e tocada.
 */
export async function releaseSoldPiece(db: D1Database, pieceId: string, nowMs: number): Promise<boolean> {
  const result = await db
    .prepare(
      "UPDATE pieces SET status = 'available', reserved_until = NULL, order_id = NULL, updated_at = ?2 " +
        "WHERE id = ?1 AND status = 'sold'",
    )
    .bind(pieceId, nowMs)
    .run();
  return (result.meta?.changes ?? 0) > 0;
}

/**
 * Grava os dados do comprador coletados pelo gateway (nome, e-mail, telefone,
 * endereco de entrega e de faturamento). Vem do webhook, nunca do navegador.
 */
export async function saveOrderCustomer(
  db: D1Database,
  orderId: string,
  data: {
    email: string | null;
    name: string | null;
    phone: string | null;
    shipping: unknown;
    billing: unknown;
  },
): Promise<void> {
  await db
    .prepare(
      'UPDATE orders SET customer_email = ?2, customer_name = ?3, customer_phone = ?4, ' +
        'shipping_address = ?5, billing_address = ?6 WHERE id = ?1',
    )
    .bind(
      orderId,
      data.email,
      data.name,
      data.phone,
      data.shipping ? JSON.stringify(data.shipping) : null,
      data.billing ? JSON.stringify(data.billing) : null,
    )
    .run();
}
