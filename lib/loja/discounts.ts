// Descontos da BORA Store (padrão Shopify): rótulos, situação, validação e datas em horário de Brasília.
// Serve para servidor e navegador.
import { z } from "zod";
import { brl, type LCategory, type LCoupon, type LProduct } from "./types";

// ---------- Datas (Brasília, sem horário de verão desde 2019) ----------
const TZ = "America/Sao_Paulo";
/** ISO → "AAAA-MM-DDTHH:mm" no horário de Brasília (valor do <input type="datetime-local">). */
export function toLocalInput(iso: string | null | undefined) {
  if (!iso) return "";
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })
      .formatToParts(new Date(iso)).map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour === "24" ? "00" : p.hour}:${p.minute}`;
}
/** "AAAA-MM-DDTHH:mm" (Brasília) → ISO. Vazio = null. */
export function fromLocalInput(v: string | null | undefined) {
  if (!v) return null;
  const d = new Date(`${v.length === 16 ? `${v}:00` : v}-03:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

// ---------- Código ----------
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** Código aleatório sem letras que confundem (0/O, 1/I). */
export function randomCode(len = 8, prefix = "") {
  const buf = new Uint32Array(len);
  globalThis.crypto.getRandomValues(buf);
  return prefix + Array.from(buf, (n) => ALPHA[n % ALPHA.length]).join("");
}
export const CODE_RE = /^[A-Z0-9]{3,20}$/;

// ---------- Situação ----------
export type DiscountStatus = "active" | "scheduled" | "expired" | "exhausted" | "inactive";
export const DSTATUS: Record<DiscountStatus, { label: string; tone: "signal" | "neutral" | "warning" | "outline" }> = {
  active: { label: "Ativo", tone: "signal" },
  scheduled: { label: "Agendado", tone: "outline" },
  expired: { label: "Expirado", tone: "neutral" },
  exhausted: { label: "Esgotado", tone: "warning" },
  inactive: { label: "Inativo", tone: "neutral" },
};
export function discountStatus(c: LCoupon, now = Date.now()): DiscountStatus {
  if (!c.active) return "inactive";
  if (c.expiresAt && new Date(c.expiresAt).getTime() < now) return "expired";
  if (c.startsAt && new Date(c.startsAt).getTime() > now) return "scheduled";
  if (c.maxUses != null && c.uses >= c.maxUses) return "exhausted";
  return "active";
}

// ---------- Rótulos ----------
export const KIND_LABEL: Record<LCoupon["kind"], string> = { percent: "Percentual", fixed: "Valor fixo", free_shipping: "Frete grátis" };
export const METHOD_LABEL: Record<LCoupon["method"], string> = { code: "Código", automatic: "Automático" };
export const valueLabel = (c: Pick<LCoupon, "kind" | "value">) => (c.kind === "percent" ? `${c.value}%` : c.kind === "fixed" ? brl(c.value) : "Frete grátis");

export function eligibilityLabel(c: LCoupon, products: Pick<LProduct, "id" | "name">[], categories: LCategory[]) {
  if (c.appliesTo === "products") {
    const names = c.productIds.map((id) => products.find((p) => p.id === id)?.name ?? id);
    return names.length === 1 ? names[0] : `${names.length} produtos`;
  }
  if (c.appliesTo === "categories") {
    const names = c.categorySlugs.map((s) => categories.find((x) => x.slug === s)?.name ?? s);
    return names.length === 1 ? names[0] : `${names.length} categorias`;
  }
  return "Toda a sacola";
}
export function requirementLabel(c: Pick<LCoupon, "minSubtotalCents" | "minQuantity">) {
  const out: string[] = [];
  if (c.minSubtotalCents > 0) out.push(`mín. ${brl(c.minSubtotalCents)}`);
  if (c.minQuantity > 0) out.push(`mín. ${c.minQuantity} ${c.minQuantity === 1 ? "peça" : "peças"}`);
  return out.join(" · ") || "Nenhum";
}
/** Nome que aparece na lista: título, ou o código. */
export const discountName = (c: Pick<LCoupon, "code" | "title" | "method">) => (c.method === "automatic" ? c.title || "Desconto automático" : c.code);

// ---------- Formulário ----------
/** O que o formulário envia (valores em reais e datas do datetime-local). */
export type DiscountInput = {
  original: string | null;
  method: "code" | "automatic";
  code: string;
  title: string;
  kind: LCoupon["kind"];
  value: string;
  appliesTo: LCoupon["appliesTo"];
  productIds: string[];
  categorySlugs: string[];
  requirement: "none" | "subtotal" | "quantity";
  minSubtotal: string;
  minQuantity: string;
  limitTotal: boolean;
  maxUses: string;
  oncePerCustomer: boolean;
  combinesWithPix: boolean;
  startsAt: string;
  hasEnd: boolean;
  endsAt: string;
  active: boolean;
};

/** "1.234,56" ou "20,5" ou "20.5" → número em reais. */
const money = (v: string) => {
  const t = String(v ?? "").trim().replace(/^R\$\s*/, "");
  return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
};
const int = (v: string) => Number(String(v ?? "").trim());
const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Data e hora inválidas.");

export const DiscountSchema = z
  .object({
    original: z.string().nullable(),
    method: z.enum(["code", "automatic"]),
    code: z.string().trim().toUpperCase(),
    title: z.string().trim().max(80, "Título com até 80 caracteres."),
    kind: z.enum(["percent", "fixed", "free_shipping"]),
    value: z.string(),
    appliesTo: z.enum(["all", "products", "categories"]),
    productIds: z.array(z.string().min(1).max(120)).max(200),
    categorySlugs: z.array(z.string().min(1).max(120)).max(100),
    requirement: z.enum(["none", "subtotal", "quantity"]),
    minSubtotal: z.string(),
    minQuantity: z.string(),
    limitTotal: z.boolean(),
    maxUses: z.string(),
    oncePerCustomer: z.boolean(),
    combinesWithPix: z.boolean(),
    startsAt: localDate,
    hasEnd: z.boolean(),
    endsAt: z.string(),
    active: z.boolean(),
  })
  .superRefine((d, ctx) => {
    const bad = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (d.method === "code" && !CODE_RE.test(d.code)) bad("code", "Código: de 3 a 20 letras (A–Z) ou números, sem espaço nem acento.");
    if (d.method === "automatic" && d.title.length < 3) bad("title", "Dê um título ao desconto automático (ele aparece na sacola).");
    if (d.kind === "percent") {
      const v = int(d.value);
      if (!Number.isInteger(v) || v < 1 || v > 100) bad("value", "Percentual inteiro de 1 a 100.");
    }
    if (d.kind === "fixed") {
      const v = money(d.value);
      if (!Number.isFinite(v) || v < 1 || v > 10_000) bad("value", "Valor fixo entre R$ 1,00 e R$ 10.000,00.");
    }
    if (d.kind !== "free_shipping" && d.appliesTo === "products" && !d.productIds.length) bad("productIds", "Escolha pelo menos um produto.");
    if (d.kind !== "free_shipping" && d.appliesTo === "categories" && !d.categorySlugs.length) bad("categorySlugs", "Escolha pelo menos uma categoria.");
    if (d.requirement === "subtotal") {
      const v = money(d.minSubtotal);
      if (!Number.isFinite(v) || v <= 0 || v > 100_000) bad("minSubtotal", "Valor mínimo maior que zero.");
    }
    if (d.requirement === "quantity") {
      const v = int(d.minQuantity);
      if (!Number.isInteger(v) || v < 1 || v > 999) bad("minQuantity", "Quantidade mínima inteira, de 1 a 999.");
    }
    if (d.limitTotal) {
      const v = int(d.maxUses);
      if (!Number.isInteger(v) || v < 1 || v > 1_000_000) bad("maxUses", "Limite de usos inteiro, a partir de 1.");
    }
    if (d.hasEnd) {
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(d.endsAt)) bad("endsAt", "Data e hora de fim inválidas.");
      else if (d.endsAt <= d.startsAt) bad("endsAt", "O fim precisa ser depois do início.");
    }
  });

/** Entrada validada → colunas do desconto (centavos e ISO). */
export function toCoupon(input: z.infer<typeof DiscountSchema>, code: string): Omit<LCoupon, "uses" | "createdAt" | "updatedAt"> {
  const d = input.kind === "free_shipping" ? { ...input, appliesTo: "all" as const } : input;
  return {
    code,
    title: d.title,
    method: d.method,
    kind: d.kind,
    value: d.kind === "percent" ? int(d.value) : d.kind === "fixed" ? Math.round(money(d.value) * 100) : 0,
    appliesTo: d.appliesTo,
    productIds: d.appliesTo === "products" ? [...new Set(d.productIds)] : [],
    categorySlugs: d.appliesTo === "categories" ? [...new Set(d.categorySlugs)] : [],
    minSubtotalCents: d.requirement === "subtotal" ? Math.round(money(d.minSubtotal) * 100) : 0,
    minQuantity: d.requirement === "quantity" ? int(d.minQuantity) : 0,
    active: d.active,
    startsAt: fromLocalInput(d.startsAt),
    expiresAt: d.hasEnd ? fromLocalInput(d.endsAt) : null,
    maxUses: d.limitTotal ? int(d.maxUses) : null,
    oncePerCustomer: d.oncePerCustomer,
    combinesWithPix: d.combinesWithPix,
  };
}

const reais = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
/** Desconto existente → formulário. copy = duplicar (código novo, sem vínculo com o original). */
export function toInput(c: LCoupon | null, copy = false): DiscountInput {
  if (!c) {
    return {
      original: null, method: "code", code: randomCode(), title: "", kind: "percent", value: "", appliesTo: "all", productIds: [], categorySlugs: [],
      requirement: "none", minSubtotal: "", minQuantity: "", limitTotal: false, maxUses: "", oncePerCustomer: false, combinesWithPix: true,
      startsAt: toLocalInput(new Date().toISOString()), hasEnd: false, endsAt: "", active: true,
    };
  }
  return {
    original: copy ? null : c.code,
    method: c.method,
    code: copy ? randomCode() : c.code,
    title: copy && c.title ? `${c.title} (cópia)` : c.title,
    kind: c.kind,
    value: c.kind === "percent" ? String(c.value) : c.kind === "fixed" ? reais(c.value) : "",
    appliesTo: c.appliesTo,
    productIds: c.productIds,
    categorySlugs: c.categorySlugs,
    requirement: c.minSubtotalCents > 0 ? "subtotal" : c.minQuantity > 0 ? "quantity" : "none",
    minSubtotal: c.minSubtotalCents > 0 ? reais(c.minSubtotalCents) : "",
    minQuantity: c.minQuantity > 0 ? String(c.minQuantity) : "",
    limitTotal: c.maxUses != null,
    maxUses: c.maxUses != null ? String(c.maxUses) : "",
    oncePerCustomer: c.oncePerCustomer,
    combinesWithPix: c.combinesWithPix,
    startsAt: toLocalInput(copy ? new Date().toISOString() : c.startsAt ?? c.createdAt ?? new Date().toISOString()),
    hasEnd: !!c.expiresAt,
    endsAt: toLocalInput(c.expiresAt),
    active: copy ? true : c.active,
  };
}
