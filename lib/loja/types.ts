// Módulo Loja (BORA Store): tipos, rótulos, máscaras e busca. Serve para servidor e navegador.

export type OrderStatus = "pending" | "paid" | "canceled" | "shipped" | "delivered" | "refunded";
export type EventKind = "created" | "paid" | "expired" | "canceled" | "refunded" | "picked_up" | "pickup_undone" | "note" | "attention"
  // Etapas do pedido (0031): ver lib/loja/etapas.ts.
  | "processing" | "packed" | "ready" | "shipped" | "delivered" | "stage_undone";

export type LItem = { variantId: string; productId: string; name: string; variantLabel: string; size: string; image: string; unitCents: number; quantity: number };
export type LEvent = { kind: EventKind; actor: string; note: string | null; at: string };

export type LOrder = {
  id: string;
  code: string;
  number: number;
  status: OrderStatus;
  name: string;
  email: string;
  phone: string;
  cpf: string;
  /** Quem retira, quando não é o comprador (nulo = o próprio comprador). */
  pickupName: string | null;
  pickupCpf: string | null;
  pickupPhone: string | null;
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  couponCode: string | null;
  paymentMethod: "pix" | "card" | "boleto";
  paymentProvider: string;
  paymentId: string | null;
  needsAttention: boolean;
  createdAt: string;
  paidAt: string | null;
  expiresAt: string | null;
  pickedUpAt: string | null;
  pickedUpBy: string | null;
  canceledAt: string | null;
  refundedAt: string | null;
  /** Etapas do pedido (0031; ver lib/loja/etapas.ts). Sem a migration ficam nulas. */
  shippingMethod: string | null;
  processingAt: string | null;
  processingBy: string | null;
  packedAt: string | null;
  packedBy: string | null;
  /** Pronto para retirada (ou enviado, quando há frete). */
  shippedAt: string | null;
  shippedBy: string | null;
  /** Resumo do pagamento devolvido pela Pagar.me ou simulado (0033). Sem a migration, nulo. */
  paymentData: import("./payment-data").PaymentData | null;
  /** De onde veio a compra: IP, CEP de cobrança e GPS (0039; ver lib/loja/geo.ts). Sem a migration ou sem dado, nulo. */
  geo: import("./geo").OrderGeo | null;
  items: LItem[];
  events: LEvent[];
};

export type LVariant = { id: string; productId: string; sku: string; color: string; size: string; stock: number; priceCents: number | null; position: number };
export type LProduct = { id: string; slug: string; name: string; priceCents: number; status: "active" | "draft" | "archived"; image: string; position: number; categorySlug: string; variants: LVariant[] };
export type LCategory = { slug: string; name: string; position: number };

/** Desconto (padrão Shopify). code é a chave: nos automáticos é um código interno gerado pelo OS. */
export type LCoupon = {
  code: string;
  title: string;
  method: "code" | "automatic";
  /** percent: value 1–100 · fixed: value em centavos · free_shipping: value 0. */
  kind: "percent" | "fixed" | "free_shipping";
  value: number;
  appliesTo: "all" | "products" | "categories";
  productIds: string[];
  categorySlugs: string[];
  minSubtotalCents: number;
  minQuantity: number;
  active: boolean;
  startsAt: string | null;
  expiresAt: string | null;
  uses: number;
  maxUses: number | null;
  oncePerCustomer: boolean;
  combinesWithPix: boolean;
  createdAt: string | null;
  updatedAt: string | null;
};

export const STATUS: Record<OrderStatus, { label: string; short: string; tone: "neutral" | "signal" | "danger" | "warning" | "outline" }> = {
  pending: { label: "Aguardando pagamento", short: "Aguardando", tone: "warning" },
  paid: { label: "Pago · a retirar", short: "A retirar", tone: "signal" },
  delivered: { label: "Retirado", short: "Retirado", tone: "outline" },
  shipped: { label: "Enviado", short: "Enviado", tone: "outline" },
  canceled: { label: "Cancelado", short: "Cancelado", tone: "neutral" },
  refunded: { label: "Reembolsado", short: "Reembolsado", tone: "danger" },
};

export const EVENT_LABEL: Record<EventKind, string> = {
  created: "Pedido criado",
  paid: "Pagamento aprovado",
  expired: "Prazo de pagamento vencido",
  canceled: "Pedido cancelado",
  refunded: "Reembolso registrado",
  picked_up: "Peças retiradas",
  pickup_undone: "Retirada desfeita",
  note: "Nota",
  attention: "Precisa de atenção",
  processing: "Processamento iniciado",
  packed: "Peças separadas",
  ready: "Pronto para retirada",
  shipped: "Pedido enviado",
  delivered: "Pedido entregue",
  stage_undone: "Etapa desfeita",
};

export const METHOD: Record<LOrder["paymentMethod"], string> = { pix: "Pix", card: "Cartão", boleto: "Boleto" };
export const PROVIDER = (p: string) => (p === "pagarme" ? "Pagar.me" : p === "mercadopago" ? "Mercado Pago" : p === "simulado" ? "Simulado (teste)" : p);

export const brl = (cents: number | null | undefined) =>
  cents == null ? "—" : new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);

export const sizeOf = (label: string) => label.split(" · ").pop()?.trim() || label;

/** Filtros da lista de pedidos (vivem na URL). */
export const STATUS_FILTERS = [
  { id: "", label: "Todos" },
  { id: "aguardando", label: "Aguardando" },
  { id: "a-retirar", label: "A retirar" },
  { id: "retirados", label: "Retirados" },
  { id: "cancelados", label: "Cancelados" },
  { id: "reembolsados", label: "Reembolsados" },
  { id: "atencao", label: "Atenção" },
] as const;

export function matchesStatus(o: LOrder, f: string | undefined) {
  switch (f) {
    case "aguardando": return o.status === "pending";
    case "a-retirar": return o.status === "paid";
    case "retirados": return o.status === "delivered";
    case "cancelados": return o.status === "canceled";
    case "reembolsados": return o.status === "refunded";
    case "atencao": return o.needsAttention;
    default: return true;
  }
}

// ---------- Máscaras (lista e ficha mostram assim até alguém com permissão revelar) ----------
export function maskCpf(c: string) {
  const d = c.replace(/\D/g, "");
  return d.length === 11 ? `${d.slice(0, 3)}.•••.•••-${d.slice(9)}` : "•••";
}
export function maskEmail(e: string) {
  const [u, dom] = e.split("@");
  if (!dom) return "•••";
  return `${u.slice(0, 2)}•••@${dom}`;
}
export function maskPhone(p: string) {
  const d = p.replace(/\D/g, "");
  return d.length >= 10 ? `(${d.slice(0, 2)}) •••••-${d.slice(-4)}` : "•••";
}
export function fmtCpf(c: string) {
  return c.replace(/\D/g, "").replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
}
export function fmtPhone(p: string) {
  const d = p.replace(/\D/g, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return p;
}

/** O que a lista e o balcão recebem: sem CPF, e-mail e telefone completos. */
export type SafeOrder = LOrder & { masked: true };
export function safe(o: LOrder): SafeOrder {
  return {
    ...o, cpf: maskCpf(o.cpf), email: maskEmail(o.email), phone: maskPhone(o.phone),
    pickupCpf: o.pickupCpf ? maskCpf(o.pickupCpf) : null, pickupPhone: o.pickupPhone ? maskPhone(o.pickupPhone) : null, masked: true,
  };
}
/** Quem vai buscar as peças: a pessoa indicada ou o próprio comprador. */
export const pickupPerson = (o: Pick<LOrder, "name" | "cpf" | "pickupName" | "pickupCpf">) =>
  o.pickupName ? { name: o.pickupName, cpf: o.pickupCpf ?? "", other: true } : { name: o.name, cpf: o.cpf, other: false };

// ---------- Busca ----------
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const CODE = /^(?:BR-?)?([2-9A-HJ-NP-Z]{6})$/i;

/** Lê o que veio do leitor de QR ou do campo: link do passe (/obrigado/{id}), ID BR-XXXXXX, número #1001. */
export function parseRef(raw: string): { kind: "id"; value: string } | { kind: "code"; value: string } | { kind: "number"; value: number } | null {
  const t = raw.trim();
  if (!t) return null;
  const u = t.match(UUID);
  if (u) return { kind: "id", value: u[0].toLowerCase() };
  const c = t.replace(/\s/g, "").match(CODE);
  // Sem o prefixo BR, exige ao menos uma letra (6 dígitos soltos podem ser parte de CPF ou telefone).
  if (c && (/^BR/i.test(t) || /[A-Z]/i.test(c[1]))) return { kind: "code", value: `BR-${c[1].toUpperCase()}` };
  const n = t.match(/^#?(\d{1,7})$/);
  if (n && Number(n[1]) >= 1000) return { kind: "number", value: Number(n[1]) };
  return null;
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Busca por ID, número, CPF (11 dígitos), telefone, e-mail ou nome. */
export function searchOrders(orders: LOrder[], q: string | undefined): LOrder[] {
  const t = (q ?? "").trim();
  if (!t) return orders;
  const ref = parseRef(t);
  if (ref) {
    const hit = orders.filter((o) => (ref.kind === "id" ? o.id === ref.value : ref.kind === "code" ? o.code === ref.value : o.number === ref.value));
    if (hit.length) return hit;
  }
  const digits = t.replace(/\D/g, "");
  if (digits.length >= 8 && digits.length === t.replace(/[\s.\-()/]/g, "").length) {
    const tel = (p: string | null) => (p ?? "").replace(/\D/g, "");
    return orders.filter((o) => o.cpf === digits || o.pickupCpf === digits || (digits.length >= 8 && (tel(o.phone).endsWith(digits) || (!!o.pickupPhone && tel(o.pickupPhone).endsWith(digits)))));
  }
  if (t.includes("@")) return orders.filter((o) => o.email.toLowerCase().includes(t.toLowerCase()));
  const parts = norm(t).split(/\s+/).filter(Boolean);
  return orders.filter((o) => {
    const n = norm(o.name);
    const pn = norm(o.pickupName ?? "");
    return parts.every((p) => n.includes(p)) || (!!pn && parts.every((p) => pn.includes(p))) || norm(o.code).includes(parts.join(""));
  });
}
