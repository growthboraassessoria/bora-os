// Carrinhos abandonados (loja.checkouts): tipos, rótulos, situação e métricas. Serve para servidor e navegador.
import { maskCpf, maskEmail, maskPhone, sizeOf, type LItem } from "./types";

export type CheckoutStep = "cart" | "contact" | "pickup" | "payment";
export type LCheckout = {
  id: string;
  token: string;
  visitorId: string | null;
  email: string | null;
  phone: string | null;
  name: string | null;
  cpf: string | null;
  lines: LItem[];
  itemCount: number;
  subtotalCents: number;
  totalCents: number;
  couponCode: string | null;
  step: CheckoutStep;
  paymentMethod: string | null;
  orderId: string | null;
  completedAt: string | null;
  recoveredAt: string | null;
  contactedAt: string | null;
  contactedBy: string | null;
  utm: Record<string, string>;
  createdAt: string;
  updatedAt: string;
};

export const STEPS: { id: CheckoutStep; label: string }[] = [
  { id: "cart", label: "Sacola" },
  { id: "contact", label: "Contato" },
  { id: "pickup", label: "Retirada" },
  { id: "payment", label: "Pagamento" },
];
export const STEP_LABEL: Record<CheckoutStep, string> = { cart: "Sacola", contact: "Contato", pickup: "Retirada", payment: "Pagamento" };

/** Sem atividade há mais que isso = abandonado. */
export const IDLE_MS = 30 * 60_000;

export type CartSit = "open" | "contacted" | "recovered" | "order";
export const CART_SIT: Record<CartSit, { label: string; tone: "neutral" | "signal" | "warning" | "outline" }> = {
  open: { label: "Aberto", tone: "warning" },
  contacted: { label: "Contatado", tone: "outline" },
  recovered: { label: "Recuperado", tone: "signal" },
  order: { label: "Virou pedido", tone: "signal" },
};
export function cartSit(c: Pick<LCheckout, "orderId" | "completedAt" | "recoveredAt" | "contactedAt">): CartSit {
  if (c.orderId || c.completedAt) return "order";
  if (c.recoveredAt) return "recovered";
  if (c.contactedAt) return "contacted";
  return "open";
}

export const hasContact = (c: Pick<LCheckout, "email" | "phone">) => !!(c.email?.trim() || c.phone?.replace(/\D/g, ""));
export const isAbandoned = (c: Pick<LCheckout, "completedAt" | "updatedAt">, now = Date.now()) => !c.completedAt && now - new Date(c.updatedAt).getTime() > IDLE_MS;
export const cartValue = (c: Pick<LCheckout, "totalCents" | "subtotalCents">) => c.totalCents || c.subtotalCents;

/** Origem: utm_source / utm_medium, ou "direto". */
export function originLabel(utm: Record<string, string>) {
  const src = utm.utm_source || utm.source || "";
  const med = utm.utm_medium || utm.medium || "";
  if (!src && !med) return "direto";
  return [src, med].filter(Boolean).join(" / ");
}

/** O que a lista e a ficha recebem: e-mail, celular e CPF mascarados. */
export type SafeCheckout = LCheckout & { masked: true };
export function safeCheckout(c: LCheckout): SafeCheckout {
  return {
    ...c,
    email: c.email ? maskEmail(c.email) : null,
    phone: c.phone ? maskPhone(c.phone) : null,
    cpf: c.cpf ? maskCpf(c.cpf) : null,
    masked: true,
  };
}

export type CartMetrics = { abandoned: number; abandonedCents: number; withContact: number; lost: number; rate: number | null; recovered: number; recoveredOrders: number };

/**
 * Métricas do período (checkouts com atividade no período):
 * abandonados = não concluídos, sem pedido e parados há 30 min; taxa = com contato que não viraram pedido ÷ com contato
 * (fora os que ainda estão em andamento); recuperados = abriram o link de recuperação.
 */
export function cartMetrics(list: LCheckout[], now = Date.now()): CartMetrics {
  const abandoned = list.filter((c) => isAbandoned(c, now) && !c.orderId);
  const settled = list.filter((c) => hasContact(c) && (c.completedAt || c.orderId || isAbandoned(c, now)));
  const lost = settled.filter((c) => !c.completedAt && !c.orderId).length;
  const rec = list.filter((c) => c.recoveredAt);
  return {
    abandoned: abandoned.length,
    abandonedCents: abandoned.reduce((n, c) => n + cartValue(c), 0),
    withContact: settled.length,
    lost,
    rate: settled.length ? (lost / settled.length) * 100 : null,
    recovered: rec.length,
    recoveredOrders: rec.filter((c) => c.completedAt || c.orderId).length,
  };
}

// ---------- Linha do banco ----------
type Row = Record<string, unknown>;
const s = (v: unknown) => (v == null ? "" : String(v));
const sn = (v: unknown) => (v == null || v === "" ? null : String(v));
export function checkoutFromRow(r: Row): LCheckout {
  const lines = (Array.isArray(r.lines) ? (r.lines as Row[]) : []).map((l): LItem => ({
    variantId: s(l.variantId ?? l.variant_id), productId: s(l.productId ?? l.product_id), name: s(l.name), variantLabel: s(l.variantLabel ?? l.variant_label),
    size: sizeOf(s(l.variantLabel ?? l.variant_label)), image: s(l.image), unitCents: Number(l.unitCents ?? l.unit_cents ?? 0), quantity: Number(l.quantity ?? 1),
  }));
  const utm: Record<string, string> = {};
  if (r.utm && typeof r.utm === "object") for (const [k, v] of Object.entries(r.utm as Row)) if (v != null && v !== "") utm[k] = String(v);
  const step = s(r.step);
  return {
    id: s(r.id), token: s(r.token), visitorId: sn(r.visitor_id), email: sn(r.email), phone: sn(r.phone), name: sn(r.name), cpf: sn(r.cpf),
    lines, itemCount: Number(r.item_count ?? lines.reduce((n, l) => n + l.quantity, 0)),
    subtotalCents: Number(r.subtotal_cents ?? 0), totalCents: Number(r.total_cents ?? 0), couponCode: sn(r.coupon_code),
    step: (["cart", "contact", "pickup", "payment"].includes(step) ? step : "cart") as CheckoutStep,
    paymentMethod: sn(r.payment_method), orderId: sn(r.order_id), completedAt: sn(r.completed_at), recoveredAt: sn(r.recovered_at),
    contactedAt: sn(r.contacted_at), contactedBy: sn(r.contacted_by), utm, createdAt: s(r.created_at), updatedAt: s(r.updated_at),
  };
}
