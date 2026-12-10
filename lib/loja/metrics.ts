// Números do painel da loja, calculados sobre o snapshot (pedidos + catálogo).
import type { LOrder, LProduct } from "./types";

const TZ = "America/Sao_Paulo";
const dayKey = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(iso));
const hourKey = (iso: string) => `${dayKey(iso)}T${new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hour12: false }).format(new Date(iso))}`;

export const isSold = (o: LOrder) => o.status === "paid" || o.status === "delivered";
const inRange = (iso: string | null, from: string, to: string) => !!iso && iso >= from && iso <= to;
const pieces = (o: LOrder) => o.items.reduce((n, i) => n + i.quantity, 0);

export type Kpis = {
  revenue: number; revenuePrev: number; paid: number; paidPrev: number; ticket: number | null; pieces: number;
  created: number; conversion: number | null; pendingCount: number; pendingCents: number; canceled: number;
  refundedCents: number; toPickup: number; pickedUp: number; soldAll: number; pixShare: number | null;
};

export function kpis(orders: LOrder[], from: string, to: string): Kpis {
  const span = new Date(to).getTime() - new Date(from).getTime();
  const pFrom = new Date(new Date(from).getTime() - span).toISOString();
  const sold = orders.filter((o) => isSold(o) && inRange(o.paidAt, from, to));
  const soldPrev = orders.filter((o) => isSold(o) && inRange(o.paidAt, pFrom, from));
  const created = orders.filter((o) => inRange(o.createdAt, from, to));
  const createdPaid = created.filter((o) => o.paidAt).length;
  const pending = orders.filter((o) => o.status === "pending");
  const revenue = sold.reduce((n, o) => n + o.totalCents, 0);
  const soldAll = orders.filter(isSold);
  return {
    revenue,
    revenuePrev: soldPrev.reduce((n, o) => n + o.totalCents, 0),
    paid: sold.length,
    paidPrev: soldPrev.length,
    ticket: sold.length ? Math.round(revenue / sold.length) : null,
    pieces: sold.reduce((n, o) => n + pieces(o), 0),
    created: created.length,
    conversion: created.length ? (createdPaid / created.length) * 100 : null,
    pendingCount: pending.length,
    pendingCents: pending.reduce((n, o) => n + o.totalCents, 0),
    canceled: created.filter((o) => o.status === "canceled").length,
    refundedCents: orders.filter((o) => o.status === "refunded" && inRange(o.refundedAt, from, to)).reduce((n, o) => n + o.totalCents, 0),
    toPickup: orders.filter((o) => o.status === "paid").length,
    pickedUp: orders.filter((o) => o.status === "delivered").length,
    soldAll: soldAll.length,
    pixShare: sold.length ? (sold.filter((o) => o.paymentMethod === "pix").length / sold.length) * 100 : null,
  };
}

/** Receita e pedidos pagos por dia (ou por hora, no período "Hoje"). */
export function series(orders: LOrder[], from: string, to: string, grain: "day" | "hour") {
  const key = grain === "hour" ? hourKey : dayKey;
  const map = new Map<string, { at: string; revenue: number; orders: number }>();
  const step = grain === "hour" ? 3600_000 : 86400_000;
  for (let t = new Date(from).getTime(); t <= new Date(to).getTime(); t += step) {
    const k = key(new Date(t).toISOString());
    if (!map.has(k)) map.set(k, { at: k, revenue: 0, orders: 0 });
  }
  for (const o of orders) {
    if (!isSold(o) || !inRange(o.paidAt, from, to)) continue;
    const k = key(o.paidAt!);
    const row = map.get(k) ?? { at: k, revenue: 0, orders: 0 };
    row.revenue += o.totalCents / 100;
    row.orders += 1;
    map.set(k, row);
  }
  return [...map.values()].sort((a, b) => a.at.localeCompare(b.at));
}

export type GridRow = { variantId: string; size: string; color: string; sold: number; pickedUp: number; reserved: number; available: number; total: number };
export type ProductGrid = { product: LProduct; rows: GridRow[]; sold: number; pickedUp: number; reserved: number; available: number; total: number; revenue: number };

/** Grade por tamanho: vendidas (pagas + retiradas), retiradas, reservadas (aguardando pagamento) e disponíveis. */
export function stockGrid(orders: LOrder[], products: LProduct[]): ProductGrid[] {
  const agg = new Map<string, { sold: number; picked: number; reserved: number; revenue: number }>();
  for (const o of orders) {
    for (const it of o.items) {
      const a = agg.get(it.variantId) ?? { sold: 0, picked: 0, reserved: 0, revenue: 0 };
      if (isSold(o)) { a.sold += it.quantity; a.revenue += it.unitCents * it.quantity; }
      if (o.status === "delivered") a.picked += it.quantity;
      if (o.status === "pending") a.reserved += it.quantity;
      agg.set(it.variantId, a);
    }
  }
  return products.map((product) => {
    const rows = product.variants.map((v) => {
      const a = agg.get(v.id) ?? { sold: 0, picked: 0, reserved: 0, revenue: 0 };
      return { variantId: v.id, size: v.size, color: v.color, sold: a.sold, pickedUp: a.picked, reserved: a.reserved, available: v.stock, total: a.sold + a.reserved + v.stock };
    });
    const sum = (k: keyof GridRow) => rows.reduce((n, r) => n + (r[k] as number), 0);
    const revenue = product.variants.reduce((n, v) => n + (agg.get(v.id)?.revenue ?? 0), 0);
    return { product, rows, sold: sum("sold"), pickedUp: sum("pickedUp"), reserved: sum("reserved"), available: sum("available"), total: sum("total"), revenue };
  });
}

export function paymentMix(orders: LOrder[], from: string, to: string) {
  const sold = orders.filter((o) => isSold(o) && inRange(o.paidAt, from, to));
  return (["pix", "card"] as const).map((m) => {
    const list = sold.filter((o) => o.paymentMethod === m);
    return { method: m, orders: list.length, cents: list.reduce((n, o) => n + o.totalCents, 0) };
  });
}

export function couponUse(orders: LOrder[]) {
  const m = new Map<string, { orders: number; cents: number }>();
  for (const o of orders) {
    if (!o.couponCode || !isSold(o)) continue;
    const r = m.get(o.couponCode) ?? { orders: 0, cents: 0 };
    r.orders += 1;
    r.cents += o.totalCents;
    m.set(o.couponCode, r);
  }
  return m;
}

export type Alert = { tone: "danger" | "warning"; text: string; href?: string };
export function alerts(orders: LOrder[], grid: ProductGrid[]): Alert[] {
  const out: Alert[] = [];
  const attention = orders.filter((o) => o.needsAttention && o.status !== "refunded");
  if (attention.length) out.push({ tone: "danger", text: `${attention.length} ${attention.length === 1 ? "pedido pago" : "pedidos pagos"} sem estoque para todas as peças`, href: "/loja/pedidos?s=atencao" });
  const soon = orders.filter((o) => o.status === "pending" && o.expiresAt && new Date(o.expiresAt).getTime() - Date.now() < 15 * 60_000);
  if (soon.length) out.push({ tone: "warning", text: `${soon.length} ${soon.length === 1 ? "Pix vence" : "Pix vencem"} nos próximos 15 minutos`, href: "/loja/pagamentos?s=aguardando" });
  for (const g of grid) {
    if (g.product.status !== "active") continue;
    const out0 = g.rows.filter((r) => r.available === 0 && r.total > 0).map((r) => r.size);
    const low = g.rows.filter((r) => r.available > 0 && r.available <= 3).map((r) => `${r.size} (${r.available})`);
    if (out0.length) out.push({ tone: "danger", text: `${g.product.name}: esgotado em ${out0.join(", ")}`, href: "/loja/estoque" });
    if (low.length) out.push({ tone: "warning", text: `${g.product.name}: últimas peças em ${low.join(", ")}`, href: "/loja/estoque" });
  }
  return out;
}
