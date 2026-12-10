// Dados da BORA Store para o módulo Loja.
// Produção: schema "loja" do banco (service_role; quem chama já conferiu a permissão do membro).
// Desenvolvimento: com LOJA_LOCAL_DIR apontando para projetos/loja-bora, lê e grava o .data/loja.json da loja local (sem banco).
import "server-only";
import { cache } from "react";
import { createHash } from "node:crypto";
import { adminClient } from "@/lib/supabase/admin";
import { applyStage, type StageAction } from "./etapas";
import { mergeCatalog, seedProduct, type LocalCatalog } from "./catalog-merge";
import { parseGeo, type OrderGeo } from "./geo";
import { sizeOf, type EventKind, type LCategory, type LCoupon, type LEvent, type LItem, type LOrder, type LProduct, type OrderStatus } from "./types";

export type Actor = { id: string | null; name: string };
export type Snapshot = { mode: "supabase" | "local"; orders: LOrder[]; products: LProduct[]; categories: LCategory[]; coupons: LCoupon[] };

export function lojaMode(): "supabase" | "local" {
  return process.env.LOJA_LOCAL_DIR && process.env.NODE_ENV !== "production" ? "local" : "supabase";
}

/** Endereço público da loja, para as fotos dos produtos. */
/** A CSP do OS só libera imagens por https; sem https (loja local), a ficha mostra as peças sem foto. */
export const lojaUrl = () => {
  const u = (process.env.LOJA_PUBLIC_URL ?? "").replace(/\/$/, "");
  return u.startsWith("https://") ? u : "";
};

export const sb = () => adminClient().schema("loja");

/** Tudo de uma vez, uma vez por requisição. A escala da pré-venda (centenas de pedidos) cabe em memória. */
export const snapshot = cache(async (): Promise<Snapshot> => (lojaMode() === "local" ? localSnapshot() : supabaseSnapshot()));

// =============================== Supabase ===============================
type Row = Record<string, unknown>;
const s = (v: unknown) => (v == null ? "" : String(v));
const sn = (v: unknown) => (v == null ? null : String(v));

/** Colunas das etapas (0031). Sem a migration, ficam nulas. */
const stageFields = (r: Row) => ({
  shippingMethod: sn(r.shipping_method), processingAt: sn(r.processing_at), processingBy: sn(r.processing_by),
  packedAt: sn(r.packed_at), packedBy: sn(r.packed_by), shippedAt: sn(r.shipped_at), shippedBy: sn(r.shipped_by),
});

function orderFromRow(r: Row): LOrder {
  const items = ((r.order_items as Row[]) ?? []).map((i): LItem => ({
    variantId: s(i.variant_id), productId: s(i.product_id), name: s(i.name), variantLabel: s(i.variant_label), size: sizeOf(s(i.variant_label)),
    image: s(i.image), unitCents: Number(i.unit_cents), quantity: Number(i.quantity),
  }));
  const events = ((r.order_events as Row[]) ?? [])
    .map((e): LEvent => ({ kind: s(e.kind) as EventKind, actor: s(e.actor), note: sn(e.note), at: s(e.at) }))
    .sort((a, b) => a.at.localeCompare(b.at));
  return {
    id: s(r.id), code: s(r.code), number: Number(r.number), status: s(r.status) as OrderStatus,
    name: s(r.name), email: s(r.email), phone: s(r.phone), cpf: s(r.cpf),
    pickupName: sn(r.pickup_name), pickupCpf: sn(r.pickup_cpf), pickupPhone: sn(r.pickup_phone),
    subtotalCents: Number(r.subtotal_cents), discountCents: Number(r.discount_cents), totalCents: Number(r.total_cents),
    couponCode: sn(r.coupon_code), paymentMethod: s(r.payment_method) as LOrder["paymentMethod"], paymentProvider: s(r.payment_provider),
    paymentId: sn(r.payment_id), needsAttention: !!r.needs_attention, createdAt: s(r.created_at), paidAt: sn(r.paid_at),
    expiresAt: sn(r.expires_at), pickedUpAt: sn(r.picked_up_at), pickedUpBy: sn(r.picked_up_by), canceledAt: sn(r.canceled_at),
    refundedAt: sn(r.refunded_at), items, events,
    paymentData: (r.payment_data as LOrder["paymentData"]) ?? null,
    geo: parseGeo(r.geo),
    ...stageFields(r),
  };
}

async function supabaseSnapshot(): Promise<Snapshot> {
  const db = sb();
  await db.rpc("release_expired_orders"); // pendentes vencidos voltam para a grade antes de contar
  const orders: LOrder[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("orders").select("*, order_items(*), order_events(*)").order("created_at", { ascending: false }).range(from, from + 999);
    if (error) throw error;
    orders.push(...(data ?? []).map(orderFromRow));
    if ((data ?? []).length < 1000) break;
  }
  const [p, v, im, c, cat] = await Promise.all([
    db.from("products").select("id,slug,name,price_cents,status,position,category_slug").order("position"),
    db.from("product_variants").select("id,product_id,sku,color,size,stock,price_cents,position").order("position"),
    db.from("product_images").select("product_id,url,position").eq("position", 0),
    db.from("coupons").select("*").order("code"),
    db.from("categories").select("slug,name,position").order("position"),
  ]);
  for (const r of [p, v, im, c, cat]) if (r.error) throw r.error;
  const img = new Map((im.data ?? []).map((x) => [s(x.product_id), s(x.url)]));
  const products: LProduct[] = (p.data ?? []).map((x) => ({
    id: s(x.id), slug: s(x.slug), name: s(x.name), priceCents: Number(x.price_cents), status: s(x.status) as LProduct["status"],
    image: img.get(s(x.id)) ?? "", position: Number(x.position), categorySlug: s(x.category_slug),
    variants: (v.data ?? []).filter((y) => y.product_id === x.id).map((y) => ({
      id: s(y.id), productId: s(y.product_id), sku: s(y.sku), color: s(y.color), size: s(y.size), stock: Number(y.stock),
      priceCents: y.price_cents == null ? null : Number(y.price_cents), position: Number(y.position),
    })),
  }));
  const coupons = (c.data ?? []).map(couponFromRow);
  const categories: LCategory[] = (cat.data ?? []).map((x) => ({ slug: s(x.slug), name: s(x.name), position: Number(x.position) }));
  return { mode: "supabase", orders, products, categories, coupons };
}

/** Linha de loja.coupons (com as colunas da 0029; sem elas, valores padrão). */
export function couponFromRow(x: Row): LCoupon {
  const arr = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
  return {
    code: s(x.code), title: s(x.title), method: x.method === "automatic" ? "automatic" : "code",
    kind: s(x.kind) as LCoupon["kind"], value: Number(x.value ?? 0),
    appliesTo: x.applies_to === "products" || x.applies_to === "categories" ? x.applies_to : "all",
    productIds: arr(x.product_ids), categorySlugs: arr(x.category_slugs),
    minSubtotalCents: Number(x.min_subtotal_cents ?? 0), minQuantity: Number(x.min_quantity ?? 0),
    active: !!x.active, startsAt: sn(x.starts_at), expiresAt: sn(x.expires_at),
    uses: Number(x.uses ?? 0), maxUses: x.max_uses == null ? null : Number(x.max_uses),
    oncePerCustomer: !!x.once_per_customer, combinesWithPix: x.combines_with_pix == null ? true : !!x.combines_with_pix,
    createdAt: sn(x.created_at), updatedAt: sn(x.updated_at),
  };
}

async function rpc(name: string, args: Record<string, unknown>) {
  const { data, error } = await sb().rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
}

// =============================== Local (desenvolvimento) ===============================
type LocalOrder = {
  id: string; code?: string; number: number; status: OrderStatus; email: string; name: string; phone: string; cpf: string;
  subtotalCents: number; discountCents: number; totalCents: number; couponCode: string | null; paymentMethod: LOrder["paymentMethod"];
  paymentProvider: string; paymentId: string | null; createdAt: string; paidAt: string | null; needsAttention?: boolean;
  pickedUpAt?: string | null; pickedUpBy?: string | null; canceledAt?: string | null; refundedAt?: string | null;
  pickupName?: string | null; pickupCpf?: string | null; pickupPhone?: string | null;
  shippingMethod?: string | null; processingAt?: string | null; processingBy?: string | null; packedAt?: string | null; packedBy?: string | null; shippedAt?: string | null; shippedBy?: string | null;
  events?: { kind: EventKind; actor: string; note?: string | null; at: string }[];
  paymentData?: LOrder["paymentData"];
  geo?: OrderGeo | null;
  items: { variantId: string; productId: string; name: string; variantLabel: string; image: string; unitCents: number; quantity: number }[];
};
type LocalDb = { stock: Record<string, number>; orders: LocalOrder[]; newsletter: string[]; seq: number; coupons?: LocalCoupon[]; catalog?: LocalCatalog };
type Seed = { products: (Omit<LProduct, "variants" | "categorySlug"> & { categorySlug?: string; variants: Omit<LVariant, "productId">[] })[]; coupons: Partial<LCoupon>[]; categories?: { slug: string; name: string; position?: number }[] };
type LVariant = LProduct["variants"][number];

const HOLD_MS = 60 * 60_000;
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
/** Igual a projetos/loja-bora/lib/orderCode.ts: pedidos locais antigos, sem ID gravado. */
function codeFromId(id: string) {
  const h = createHash("sha256").update(id).digest();
  let c = "BR-";
  for (let i = 0; i < 6; i++) c += ALPHABET[h[i] % ALPHABET.length];
  return c;
}

// Só o modo local lê arquivos. O import fica fora do bundle para o build não rastrear o projeto inteiro.
const fs = () => import(/* turbopackIgnore: true */ "node:fs/promises") as Promise<typeof import("node:fs/promises")>;
const dir = () => (process.env.LOJA_LOCAL_DIR ?? ".").replace(/\/+$/, "");
const file = () => `${dir()}/.data/loja.json`;
async function readDb(): Promise<LocalDb> {
  try {
    return JSON.parse(await (await fs()).readFile(file(), "utf8")) as LocalDb;
  } catch {
    return { stock: {}, orders: [], newsletter: [], seq: 1000 };
  }
}
async function readSeed(): Promise<Seed> {
  return JSON.parse(await (await fs()).readFile(`${dir()}/supabase/seed.json`, "utf8")) as Seed;
}

let queue: Promise<unknown> = Promise.resolve();
/** Lê, aplica e grava. Leitura pura (write = false) só grava se algum pendente venceu. */
function withDb<T>(fn: (d: LocalDb, seed: Seed) => T, write = true): Promise<T> {
  const run = queue.then(async () => {
    const [d, seed] = await Promise.all([readDb(), readSeed()]);
    const released = releaseLocal(d, seed);
    const out = fn(d, seed);
    if (write || released) {
      // Gravação atômica (temporário + rename): a loja lê o mesmo arquivo e nunca vê JSON pela metade.
      const f = await fs();
      const tmp = `${file()}.${process.pid}.os.tmp`;
      await f.writeFile(tmp, JSON.stringify(d, null, 2));
      await f.rename(tmp, file());
    }
    return out;
  });
  queue = run.catch(() => undefined);
  return run;
}

const seedStock = (seed: Seed) => new Map(seed.products.flatMap((p) => p.variants.map((v) => [v.id, v.stock] as const)));
function addStock(d: LocalDb, seed: Seed, o: LocalOrder, sign: 1 | -1) {
  const base = seedStock(seed);
  for (const it of o.items) d.stock[it.variantId] = (d.stock[it.variantId] ?? base.get(it.variantId) ?? 0) + sign * it.quantity;
}
function releaseLocal(d: LocalDb, seed: Seed) {
  const now = Date.now();
  let changed = false;
  for (const o of d.orders) {
    if (o.status !== "pending" || now - new Date(o.createdAt).getTime() < HOLD_MS) continue;
    o.status = "canceled";
    o.canceledAt = new Date().toISOString();
    (o.events ??= []).push({ kind: "expired", actor: "Sistema", note: "Prazo de pagamento terminou; peças voltaram para a grade.", at: o.canceledAt });
    addStock(d, seed, o, 1);
    changed = true;
  }
  return changed;
}

function fromLocal(o: LocalOrder): LOrder {
  const events: LEvent[] = o.events?.length
    ? o.events.map((e) => ({ kind: e.kind, actor: e.actor, note: e.note ?? null, at: e.at }))
    : [{ kind: "created", actor: "Loja", note: null, at: o.createdAt }, ...(o.paidAt ? [{ kind: "paid" as const, actor: o.paymentProvider === "pagarme" ? "Pagar.me" : "Pagamento", note: null, at: o.paidAt }] : [])];
  return {
    id: o.id, code: o.code || codeFromId(o.id), number: o.number, status: o.status, name: o.name, email: o.email, phone: o.phone, cpf: o.cpf,
    pickupName: o.pickupName ?? null, pickupCpf: o.pickupCpf ?? null, pickupPhone: o.pickupPhone ?? null,
    subtotalCents: o.subtotalCents, discountCents: o.discountCents, totalCents: o.totalCents, couponCode: o.couponCode,
    paymentMethod: o.paymentMethod, paymentProvider: o.paymentProvider, paymentId: o.paymentId, needsAttention: !!o.needsAttention,
    createdAt: o.createdAt, paidAt: o.paidAt, expiresAt: o.status === "pending" ? new Date(new Date(o.createdAt).getTime() + HOLD_MS).toISOString() : null,
    pickedUpAt: o.pickedUpAt ?? null, pickedUpBy: o.pickedUpBy ?? null, canceledAt: o.canceledAt ?? null, refundedAt: o.refundedAt ?? null,
    shippingMethod: o.shippingMethod ?? null, processingAt: o.processingAt ?? null, processingBy: o.processingBy ?? null,
    packedAt: o.packedAt ?? null, packedBy: o.packedBy ?? null, shippedAt: o.shippedAt ?? null, shippedBy: o.shippedBy ?? null,
    paymentData: o.paymentData ?? null,
    geo: parseGeo(o.geo),
    items: o.items.map((i) => ({ ...i, size: sizeOf(i.variantLabel) })),
    events: events.sort((a, b) => a.at.localeCompare(b.at)),
  };
}

async function localSnapshot(): Promise<Snapshot> {
  return withDb((d, seed) => {
    const orders = d.orders.map(fromLocal).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    // Cadastro feito no OS (Loja → Produtos e Coleções) por cima do seed: ver lib/loja/catalog-merge.ts.
    const cat = mergeCatalog(
      seed.products.map((p) => seedProduct(p as unknown as Parameters<typeof seedProduct>[0])),
      (seed.categories ?? []).map((c, i) => ({ id: (c as { id?: string }).id ?? c.slug, slug: c.slug, name: c.name, description: "", image: "", position: c.position ?? i })),
      d.catalog,
    );
    const products: LProduct[] = cat.products.map((p) => ({
      id: p.id, slug: p.slug, name: p.name, priceCents: p.priceCents, status: p.status, image: p.images[0]?.url ?? "", position: p.position, categorySlug: p.categorySlug,
      variants: p.variants.map((v, i) => ({ id: v.id, productId: p.id, sku: v.sku, color: v.color, size: v.size, priceCents: v.priceCents, position: v.position ?? i, stock: d.stock[v.id] ?? v.stock })),
    }));
    // Descontos gravados no arquivo pelo OS (ver "Descontos no modo local"); sem eles, os do seed.
    const coupons = Array.isArray(d.coupons) ? d.coupons.map((c) => ({ ...toLocalCoupon(c), uses: localUses(d, c.code) })) : seed.coupons.map((c) => couponFromRow({
      code: c.code, title: c.title, method: c.method, kind: c.kind, value: c.value, min_subtotal_cents: c.minSubtotalCents, active: c.active ?? true,
      expires_at: c.expiresAt, max_uses: c.maxUses, uses: d.orders.filter((o) => o.couponCode === c.code).length,
    }));
    const categories = cat.collections.map((c) => ({ slug: c.slug, name: c.name, position: c.position }));
    return { mode: "local" as const, orders, products, categories, coupons };
  }, false);
}

function findLocal(d: LocalDb, ref: string) {
  const r = ref.trim().toUpperCase();
  return d.orders.find((o) => o.id.toUpperCase() === r || (o.code || codeFromId(o.id)) === (r.startsWith("BR-") ? r : `BR-${r}`) || `#${o.number}` === r || String(o.number) === r);
}
function ev(o: LocalOrder, kind: EventKind, a: Actor, note?: string | null) {
  (o.events ??= fromLocal(o).events.map((e) => ({ ...e }))).push({ kind, actor: a.name, note: note?.trim() || null, at: new Date().toISOString() });
}
function must(o: LocalOrder | undefined): LocalOrder {
  if (!o) throw new Error("nao_encontrado");
  return o;
}

// ---------- Descontos no modo local ----------
// Ficam na chave "coupons" do .data/loja.json da loja local, que a loja também lê a cada orçamento (lib/server/catalog.ts):
// criar, salvar, ativar, desativar e excluir valem na hora no checkout local. Sem a chave valem os do seed;
// a primeira gravação copia o seed para o arquivo (para voltar ao seed, apague a chave "coupons").
type LocalCoupon = Omit<LCoupon, "uses">;
const fsSync = () => import(/* turbopackIgnore: true */ "node:fs") as Promise<typeof import("node:fs")>;

function toLocalCoupon(c: Partial<LCoupon>): LocalCoupon {
  return {
    code: String(c.code ?? ""), title: c.title ?? "", method: c.method === "automatic" ? "automatic" : "code", kind: c.kind ?? "percent", value: Number(c.value ?? 0),
    appliesTo: c.appliesTo === "products" || c.appliesTo === "categories" ? c.appliesTo : "all", productIds: c.productIds ?? [], categorySlugs: c.categorySlugs ?? [],
    minSubtotalCents: Number(c.minSubtotalCents ?? 0), minQuantity: Number(c.minQuantity ?? 0), active: c.active ?? true,
    startsAt: c.startsAt ?? null, expiresAt: c.expiresAt ?? null, maxUses: c.maxUses ?? null,
    oncePerCustomer: !!c.oncePerCustomer, combinesWithPix: c.combinesWithPix ?? true, createdAt: c.createdAt ?? null, updatedAt: c.updatedAt ?? null,
  };
}
/** Usos no modo local = pedidos gravados com o código (a loja local conta igual). */
const localUses = (d: LocalDb, code: string) => (d.orders ?? []).filter((o) => o.couponCode === code).length;

/** Lê, altera e grava os descontos do arquivo. Arquivo ilegível = erro (nunca grava por cima dos pedidos). */
function withLocalCoupons<T>(fn: (list: LocalCoupon[], d: LocalDb) => T): Promise<T> {
  const run = queue.then(async () => {
    const [f, seed] = await Promise.all([fsSync(), readSeed()]);
    // Daqui até gravar é síncrono e a gravação é atômica (temporário + rename), como na loja, que grava o mesmo arquivo.
    let raw = "";
    try {
      raw = f.readFileSync(file(), "utf8");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }
    const d = (raw ? JSON.parse(raw) : { stock: {}, orders: [], newsletter: [], seq: 1000 }) as LocalDb;
    const list = (d.coupons = Array.isArray(d.coupons) ? d.coupons : seed.coupons.map(toLocalCoupon));
    const out = fn(list, d);
    f.mkdirSync(`${dir()}/.data`, { recursive: true });
    const tmp = `${file()}.${process.pid}.tmp`;
    f.writeFileSync(tmp, JSON.stringify(d, null, 2));
    f.renameSync(tmp, file());
    return out;
  });
  queue = run.catch(() => undefined);
  return run;
}

function localGetCoupon(code: string): Promise<LCoupon | null> {
  return withDb((d, seed) => {
    const c = (Array.isArray(d.coupons) ? d.coupons : seed.coupons.map(toLocalCoupon)).find((x) => x.code === code);
    return c ? { ...toLocalCoupon(c), uses: localUses(d, code) } : null;
  }, false);
}

function localSetCouponActive(code: string, active: boolean) {
  return withLocalCoupons((list) => {
    const c = list.find((x) => x.code === code);
    if (!c) throw new Error("nao_encontrado");
    c.active = active;
    c.updatedAt = new Date().toISOString();
  });
}

/** Mesmas regras do banco: código repetido recusa; com uso, o código não muda e o limite não fica abaixo dos usos. */
function localSaveCoupon(c: CouponWrite, original: string | null) {
  return withLocalCoupons((list, d) => {
    const now = new Date().toISOString();
    if (!original) {
      if (list.some((x) => x.code === c.code)) throw new Error("duplicate key");
      list.push({ ...c, createdAt: now, updatedAt: now });
      return;
    }
    const i = list.findIndex((x) => x.code === original);
    if (i < 0) throw new Error("nao_encontrado");
    const uses = localUses(d, original);
    if (c.code !== original && uses > 0) throw new Error("desconto_usado_codigo");
    if (c.maxUses != null && c.maxUses < uses) throw new Error("desconto_limite_abaixo");
    if (c.code !== original && list.some((x) => x.code === c.code)) throw new Error("duplicate key");
    list[i] = { ...c, createdAt: list[i].createdAt ?? now, updatedAt: now };
  });
}

/** Sem uso: exclui. Com uso: só desativa. */
function localDeleteCoupon(code: string): Promise<"deleted" | "deactivated"> {
  return withLocalCoupons((list, d) => {
    const i = list.findIndex((x) => x.code === code);
    if (i < 0) throw new Error("nao_encontrado");
    if (localUses(d, code) > 0) {
      list[i].active = false;
      list[i].updatedAt = new Date().toISOString();
      return "deactivated" as const;
    }
    list.splice(i, 1);
    return "deleted" as const;
  });
}

// =============================== Ações ===============================
export async function confirmPickup(ref: string, a: Actor, note?: string) {
  if (lojaMode() === "supabase") return (await rpc("confirm_pickup", { p_ref: ref, p_actor: a.name, p_actor_id: a.id, p_note: note ?? null })) as { id: string; code: string; number: number };
  return withDb((d) => {
    const o = must(findLocal(d, ref));
    if (o.status === "delivered") throw new Error("ja_retirado");
    if (o.status !== "paid") throw new Error(`retirada_bloqueada:${o.status}`);
    o.status = "delivered";
    o.pickedUpAt = new Date().toISOString();
    o.pickedUpBy = a.name;
    ev(o, "picked_up", a, note);
    return { id: o.id, code: o.code || codeFromId(o.id), number: o.number };
  });
}

export async function undoPickup(id: string, a: Actor, note: string) {
  if (lojaMode() === "supabase") return void (await rpc("undo_pickup", { p_order_id: id, p_actor: a.name, p_actor_id: a.id, p_note: note }));
  await withDb((d) => {
    const o = must(d.orders.find((x) => x.id === id));
    if (o.status !== "delivered") throw new Error(`pedido_invalido:${o.status}`);
    o.status = "paid";
    o.pickedUpAt = null;
    o.pickedUpBy = null;
    ev(o, "pickup_undone", a, note);
  });
}

export async function payOrder(id: string, a: Actor, note: string) {
  if (lojaMode() === "supabase") return void (await rpc("pay_order", { p_order_id: id, p_payment_id: null, p_actor: a.name, p_actor_id: a.id, p_note: note }));
  await withDb((d, seed) => {
    const o = must(d.orders.find((x) => x.id === id));
    if (o.status === "paid" || o.status === "delivered") return;
    if (o.status === "refunded") throw new Error("pedido_invalido:refunded");
    if (o.status === "canceled") {
      const base = seedStock(seed);
      const short = o.items.some((it) => (d.stock[it.variantId] ?? base.get(it.variantId) ?? 0) < it.quantity);
      if (!short) addStock(d, seed, o, -1);
      o.needsAttention = short;
    }
    o.status = "paid";
    o.paidAt = new Date().toISOString();
    o.canceledAt = null;
    ev(o, "paid", a, note);
    if (o.needsAttention) ev(o, "attention", { id: null, name: "Sistema" }, "Pago depois de cancelado e sem estoque para todas as peças. Resolver com o comprador.");
  });
}

export async function cancelOrder(id: string, a: Actor, reason: string) {
  if (lojaMode() === "supabase") return void (await rpc("cancel_order", { p_order_id: id, p_actor: a.name, p_actor_id: a.id, p_reason: reason }));
  await withDb((d, seed) => {
    const o = must(d.orders.find((x) => x.id === id));
    if (o.status !== "pending" && o.status !== "paid") throw new Error(`pedido_invalido:${o.status}`);
    addStock(d, seed, o, 1);
    o.status = "canceled";
    o.canceledAt = new Date().toISOString();
    ev(o, "canceled", a, reason);
  });
}

export async function refundOrder(id: string, a: Actor, reason: string) {
  if (lojaMode() === "supabase") return void (await rpc("refund_order", { p_order_id: id, p_actor: a.name, p_actor_id: a.id, p_reason: reason }));
  await withDb((d, seed) => {
    const o = must(d.orders.find((x) => x.id === id));
    if (!o.paidAt || !["paid", "delivered", "canceled"].includes(o.status)) throw new Error(`pedido_invalido:${o.status}`);
    if (o.status === "paid") addStock(d, seed, o, 1);
    o.status = "refunded";
    o.refundedAt = new Date().toISOString();
    ev(o, "refunded", a, reason);
  });
}

/** Avança ou volta a etapa do pedido (lib/loja/etapas.ts). Banco: loja.set_order_stage (0031). Devolve a etapa em que ficou. */
export async function setOrderStage(id: string, stage: StageAction, a: Actor, note?: string | null): Promise<string> {
  if (lojaMode() === "supabase") return String(await rpc("set_order_stage", { p_order_id: id, p_stage: stage, p_actor: a.name, p_actor_id: a.id, p_note: note ?? null }));
  return withDb((d) => {
    const o = must(d.orders.find((x) => x.id === id));
    const r = applyStage(o, stage, a.name, note?.trim() || null);
    ev(o, r.kind, a, note);
    return r.result;
  });
}

export async function addNote(id: string, a: Actor, note: string) {
  if (!note.trim()) throw new Error("invalido: nota");
  if (lojaMode() === "supabase") return void (await rpc("add_order_note", { p_order_id: id, p_actor: a.name, p_actor_id: a.id, p_note: note }));
  await withDb((d) => ev(must(d.orders.find((x) => x.id === id)), "note", a, note.slice(0, 1000)));
}

export async function setStock(variantId: string, stock: number) {
  if (!Number.isInteger(stock) || stock < 0 || stock > 9999) throw new Error("invalido: estoque");
  if (lojaMode() === "supabase") {
    const { error } = await sb().from("product_variants").update({ stock }).eq("id", variantId);
    if (error) throw new Error(error.message);
    return;
  }
  await withDb((d) => { d.stock[variantId] = stock; });
}

export async function setPrice(productId: string, cents: number) {
  if (!Number.isInteger(cents) || cents < 100 || cents > 10_000_00) throw new Error("invalido: preco");
  if (lojaMode() === "local") throw new Error("so_com_banco");
  const { error } = await sb().from("products").update({ price_cents: cents, updated_at: new Date().toISOString() }).eq("id", productId);
  if (error) throw new Error(error.message);
}

export async function setProductStatus(productId: string, status: "active" | "draft") {
  if (lojaMode() === "local") throw new Error("so_com_banco");
  const { error } = await sb().from("products").update({ status, updated_at: new Date().toISOString() }).eq("id", productId);
  if (error) throw new Error(error.message);
}

export async function setCouponActive(code: string, active: boolean) {
  if (lojaMode() === "local") return localSetCouponActive(code, active);
  const { data, error } = await sb().from("coupons").update({ active, updated_at: new Date().toISOString() }).eq("code", code).select("code");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("nao_encontrado");
}

/** Colunas de loja.coupons a partir do desconto já validado (lib/loja/discounts.ts). */
export type CouponWrite = Omit<LCoupon, "uses" | "createdAt" | "updatedAt">;
const couponRow = (c: CouponWrite) => ({
  code: c.code, title: c.title, method: c.method, kind: c.kind, value: c.value, applies_to: c.appliesTo,
  product_ids: c.appliesTo === "products" ? c.productIds : [], category_slugs: c.appliesTo === "categories" ? c.categorySlugs : [],
  min_subtotal_cents: c.minSubtotalCents, min_quantity: c.minQuantity, active: c.active, starts_at: c.startsAt, expires_at: c.expiresAt,
  max_uses: c.maxUses, once_per_customer: c.oncePerCustomer, combines_with_pix: c.combinesWithPix, updated_at: new Date().toISOString(),
});

export async function getCoupon(code: string): Promise<LCoupon | null> {
  if (lojaMode() === "local") return localGetCoupon(code);
  const { data, error } = await sb().from("coupons").select("*").eq("code", code).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? couponFromRow(data) : null;
}

/** Cria (original = null) ou salva o desconto. Trocar o código só vale para desconto sem uso. */
export async function saveCoupon(c: CouponWrite, original: string | null) {
  if (lojaMode() === "local") return localSaveCoupon(c, original);
  if (!original) {
    const { error } = await sb().from("coupons").insert({ ...couponRow(c), uses: 0 });
    if (error) throw new Error(error.message);
    return;
  }
  const cur = await getCoupon(original);
  if (!cur) throw new Error("nao_encontrado");
  if (c.code !== original && (cur.uses > 0 || (await couponOrders(original)) > 0)) throw new Error("desconto_usado_codigo");
  if (c.maxUses != null && c.maxUses < cur.uses) throw new Error("desconto_limite_abaixo");
  const { error } = await sb().from("coupons").update(couponRow(c)).eq("code", original);
  if (error) throw new Error(error.message);
}

/** Pedidos (de qualquer status) que usaram o código. */
async function couponOrders(code: string) {
  const { count, error } = await sb().from("orders").select("id", { count: "exact", head: true }).eq("coupon_code", code);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

/** Exclui só desconto nunca usado; com uso, desativa e devolve "deactivated". */
export async function deleteCoupon(code: string): Promise<"deleted" | "deactivated"> {
  if (lojaMode() === "local") return localDeleteCoupon(code);
  const cur = await getCoupon(code);
  if (!cur) throw new Error("nao_encontrado");
  if (cur.uses > 0 || (await couponOrders(code)) > 0) {
    await setCouponActive(code, false);
    return "deactivated";
  }
  const { error } = await sb().from("coupons").delete().eq("code", code).eq("uses", 0);
  if (error) throw new Error(error.message);
  return "deleted";
}
