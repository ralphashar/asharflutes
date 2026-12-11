/**
 * Idiomas do site e do e-mail de confirmacao — Onda 2.8 (2026-12-10).
 *
 * O site e multilinque (PT-BR, EN, FR, ES, IT). A escolha de idioma fica no
 * navegador, entao ela viaja junto com o pedido: o e-mail de confirmacao do
 * comprador sai **no idioma que ele escolheu**, e a tela de pagamento da
 * Stripe tambem.
 *
 * Quando o idioma nao vem (link antigo, chamada direta, pedido sem o campo),
 * o padrao e **ingles** — lingua generica, e o assunto do e-mail leva sempre
 * o id do pedido e o valor, que sao universais.
 */

export const LANGS = ['pt', 'en', 'fr', 'es', 'it'] as const;
export type Lang = (typeof LANGS)[number];

/** Padrao quando o idioma nao pode ser determinado. */
export const DEFAULT_LANG: Lang = 'en';

/**
 * Normaliza o idioma vindo do navegador. Aceita `pt-BR`, `pt`, `en-US`…
 * O que nao for reconhecido vira o padrao.
 */
export function normalizeLang(valor: unknown): Lang {
  const bruto = typeof valor === 'string' ? valor.trim().toLowerCase() : '';
  if (!bruto) return DEFAULT_LANG;
  const base = bruto.split('-')[0];
  if ((LANGS as readonly string[]).includes(base)) return base as Lang;
  return DEFAULT_LANG;
}

/**
 * `locale` aceito pela Stripe para a tela de checkout hospedada.
 * A Stripe so aceita os codigos dela — 'pt-BR' e o codigo do portugues do
 * Brasil (o generico 'pt' tambem existe, mas o do Brasil e o certo aqui).
 */
export function stripeLocale(lang: Lang): string {
  const mapa: Record<Lang, string> = {
    pt: 'pt-BR',
    en: 'en',
    fr: 'fr',
    es: 'es',
    it: 'it',
  };
  return mapa[lang];
}

/** Texto do e-mail de confirmacao enviado ao comprador. */
export interface TextoConfirmacao {
  /** Monta o assunto: id do pedido, peca e valor. */
  subject: (pedido: string, peca: string, valor: string) => string;
  title: string;
  lead: string;
  order: string;
  piece: string;
  amount: string;
  delivery: string;
  nextTitle: string;
  next: string;
  /** Rotulo do link para a pagina de status do pedido. */
  statusLink: string;
  thanks: string;
  sign: string;
}

export const CONFIRMACAO: Record<Lang, TextoConfirmacao> = {
  pt: {
    subject: (pedido, peca, valor) => `Pedido ${pedido} — ${peca} — ${valor}`,
    title: 'Pagamento confirmado',
    lead: 'Recebemos o seu pagamento. A peça foi reservada para você e sai do acervo — é única e não volta.',
    order: 'Pedido',
    piece: 'Peça',
    amount: 'Valor',
    delivery: 'Endereço de entrega',
    nextTitle: 'O que acontece agora',
    next: 'A peça segue por envio expresso, com seguro e rastreio. Você recebe o código de rastreio por e-mail assim que a encomenda for despachada.',
    statusLink: 'Acompanhe seu pedido:',
    thanks: 'Obrigado pela confiança no ateliê.',
    sign: 'Ateliê Ashar',
  },
  en: {
    subject: (pedido, peca, valor) => `Order ${pedido} — ${peca} — ${valor}`,
    title: 'Payment confirmed',
    lead: 'We received your payment. This piece is reserved for you and leaves the collection — it is one of a kind, and it will not come back.',
    order: 'Order',
    piece: 'Piece',
    amount: 'Amount',
    delivery: 'Delivery address',
    nextTitle: 'What happens next',
    next: 'The piece travels by express shipping, insured and tracked. You receive the tracking number by email as soon as the parcel is dispatched.',
    statusLink: 'Track your order:',
    thanks: 'Thank you for trusting the atelier.',
    sign: 'The Ashar atelier',
  },
  fr: {
    subject: (pedido, peca, valor) => `Commande ${pedido} — ${peca} — ${valor}`,
    title: 'Paiement confirmé',
    lead: 'Nous avons reçu votre paiement. Cette pièce vous est réservée et quitte la collection — elle est unique et ne revient pas.',
    order: 'Commande',
    piece: 'Pièce',
    amount: 'Montant',
    delivery: 'Adresse de livraison',
    nextTitle: 'La suite',
    next: "La pièce part en express, assurée et suivie. Vous recevez le numéro de suivi par e-mail dès l'expédition du colis.",
    statusLink: 'Suivez votre commande :',
    thanks: "Merci de faire confiance à l'atelier.",
    sign: "L'atelier Ashar",
  },
  es: {
    subject: (pedido, peca, valor) => `Pedido ${pedido} — ${peca} — ${valor}`,
    title: 'Pago confirmado',
    lead: 'Hemos recibido tu pago. Esta pieza está reservada para ti y sale del acervo: es única y no vuelve.',
    order: 'Pedido',
    piece: 'Pieza',
    amount: 'Importe',
    delivery: 'Dirección de envío',
    nextTitle: 'Qué pasa ahora',
    next: 'La pieza viaja por envío exprés, con seguro y seguimiento. Recibirás el número de seguimiento por correo en cuanto se despache el paquete.',
    statusLink: 'Sigue tu pedido:',
    thanks: 'Gracias por confiar en el taller.',
    sign: 'El taller Ashar',
  },
  it: {
    subject: (pedido, peca, valor) => `Ordine ${pedido} — ${peca} — ${valor}`,
    title: 'Pagamento confermato',
    lead: 'Abbiamo ricevuto il tuo pagamento. Questo pezzo è riservato a te ed esce dal patrimonio: è unico e non torna indietro.',
    order: 'Ordine',
    piece: 'Pezzo',
    amount: 'Importo',
    delivery: 'Indirizzo di spedizione',
    nextTitle: 'Cosa succede ora',
    next: 'Il pezzo viaggia in expresso, assicurato e tracciato. Riceverai il numero di tracciamento via e-mail appena il pacco viene spedito.',
    statusLink: 'Segui il tuo ordine:',
    thanks: "Grazie per la fiducia nell'atelier.",
    sign: "L'atelier Ashar",
  },
};

/**
 * Texto do e-mail de **envio** (pedido despachado, com o link de rastreio).
 *
 * Existe porque a confirmacao de compra ja promete isto ao comprador ("voce
 * recebe o codigo de rastreio quando a encomenda for despachada") — e o aviso
 * tem que sair no idioma em que a compra foi feita, nao em ingles.
 */
export interface TextoEnvio {
  subject: (pedido: string, peca: string) => string;
  title: string;
  lead: string;
  order: string;
  piece: string;
  tracking: string;
  note: string;
  statusLink: string;
  thanks: string;
  sign: string;
}

export const ENVIO: Record<Lang, TextoEnvio> = {
  pt: {
    subject: (pedido, peca) => `Pedido ${pedido} — ${peca} a caminho`,
    title: 'Pedido enviado',
    lead: 'A encomenda saiu do atelie e esta a caminho. O prazo de entrega e de 4 a 15 dias uteis.',
    order: 'Pedido',
    piece: 'Peca',
    tracking: 'Rastreio',
    note: 'Acompanhe a entrega pelo link abaixo. Se o link nao abrir, copie o endereco no navegador.',
    statusLink: 'Acompanhe seu pedido:',
    thanks: 'Obrigado pela confianca no atelie.',
    sign: 'O atelie Ashar',
  },
  en: {
    subject: (pedido, peca) => `Order ${pedido} — ${peca} on its way`,
    title: 'Order shipped',
    lead: 'Your parcel has left the atelier and is on its way. Delivery takes 4 to 15 business days.',
    order: 'Order',
    piece: 'Piece',
    tracking: 'Tracking',
    note: 'Follow the delivery through the link below. If it does not open, paste the address in your browser.',
    statusLink: 'Track your order:',
    thanks: 'Thank you for trusting the atelier.',
    sign: 'The Ashar atelier',
  },
  fr: {
    subject: (pedido, peca) => `Commande ${pedido} — ${peca} en route`,
    title: 'Commande expédiée',
    lead: "Le colis a quitté l'atelier et il est en route. La livraison prend de 4 à 15 jours ouvrés.",
    order: 'Commande',
    piece: 'Pièce',
    tracking: 'Suivi',
    note: "Suivez la livraison via le lien ci-dessous. S'il ne s'ouvre pas, collez l'adresse dans votre navigateur.",
    statusLink: 'Suivez votre commande :',
    thanks: "Merci de faire confiance à l'atelier.",
    sign: "L'atelier Ashar",
  },
  es: {
    subject: (pedido, peca) => `Pedido ${pedido} — ${peca} en camino`,
    title: 'Pedido enviado',
    lead: 'El paquete salió del taller y está en camino. La entrega tarda de 4 a 15 días hábiles.',
    order: 'Pedido',
    piece: 'Pieza',
    tracking: 'Seguimiento',
    note: 'Sigue la entrega por el enlace de abajo. Si no se abre, copia la dirección en tu navegador.',
    statusLink: 'Sigue tu pedido:',
    thanks: 'Gracias por confiar en el taller.',
    sign: 'El taller Ashar',
  },
  it: {
    subject: (pedido, peca) => `Ordine ${pedido} — ${peca} in viaggio`,
    title: 'Ordine spedito',
    lead: "Il pacco ha lasciato l'atelier ed è in viaggio. La consegna richiede da 4 a 15 giorni lavorativi.",
    order: 'Ordine',
    piece: 'Pezzo',
    tracking: 'Tracciamento',
    note: "Segui la consegna tramite il link qui sotto. Se non si apre, incolla l'indirizzo nel browser.",
    statusLink: 'Segui il tuo ordine:',
    thanks: "Grazie per la fiducia nell'atelier.",
    sign: "L'atelier Ashar",
  },
};
