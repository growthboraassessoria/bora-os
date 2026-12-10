// Cadastro de produtos da BORA Store no padrão da Shopify: produto, opções (até 3), variantes (combinações) e coleções.
// Serve para servidor e navegador. O formato do produto é o mesmo da loja (projetos/loja-bora/lib/types.ts).
import { z } from "zod";

export type CStatus = "active" | "draft" | "archived";
export type COptionValue = { value: string; hex?: string | null };
export type COption = { name: string; values: COptionValue[] };
export type CImage = { url: string; alt: string; color?: string | null };
export type CVariant = {
  id: string; sku: string; color: string; colorHex: string; size: string; priceCents: number | null; stock: number;
  options?: Record<string, string>; image?: string | null; compareAtCents?: number | null; barcode?: string | null;
  /** Variante removida que já foi vendida: some da loja, os pedidos continuam apontando para ela. */
  archived?: boolean;
  position?: number;
};
export type CProduct = {
  id: string; slug: string; name: string; subtitle: string; description: string; categorySlug: string;
  priceCents: number; compareAtCents: number | null; badges: string[]; tags: string[]; featured: boolean;
  highlights: string[]; details: { label: string; value: string }[]; care: string; images: CImage[]; variants: CVariant[];
  position: number; status: CStatus;
  options?: COption[]; productType?: string; costCents?: number | null; seoTitle?: string; seoDescription?: string;
  /** Coleções em que o produto está (slugs) e a posição dele em cada uma. */
  collections?: string[]; collectionPos?: Record<string, number>;
};
export type CCollection = { id: string; slug: string; name: string; description: string; image: string; position: number };

export const PSTATUS: Record<CStatus, { label: string; tone: "signal" | "neutral" | "outline" }> = {
  active: { label: "Ativo", tone: "signal" },
  draft: { label: "Rascunho", tone: "neutral" },
  archived: { label: "Arquivado", tone: "outline" },
};

export const MAX_OPTIONS = 3;
export const MAX_VARIANTS = 100;
export const SIZE_ORDER = ["PP", "P", "M", "G", "GG", "XGG", "34-38", "39-43", "U"];
export const isColorOption = (name: string) => /^(cor|cores|color|colou?r)$/i.test(name.trim());
export const isSizeOption = (name: string) => /^(tamanho|tamanhos|tam\.?|size)$/i.test(name.trim());

/** "Camiseta Dri-Fit BORA" → "camiseta-dri-fit-bora". */
export function slugify(s: string, max = 80) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, max).replace(/-+$/, "");
}
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Opções do produto; produto antigo (sem options) vira Cor + Tamanho a partir das variantes. */
export function productOptions(p: Pick<CProduct, "options" | "variants">): COption[] {
  if (p.options?.length) return p.options;
  const vs = p.variants.filter((v) => !v.archived);
  const colors = [...new Map(vs.filter((v) => v.color).map((v) => [v.color, v.colorHex])).entries()];
  const sizes = [...new Set(vs.map((v) => v.size).filter(Boolean))].sort((a, b) => SIZE_ORDER.indexOf(a) - SIZE_ORDER.indexOf(b));
  const out: COption[] = [];
  if (colors.length) out.push({ name: "Cor", values: colors.map(([value, hex]) => ({ value, hex })) });
  if (sizes.length && !(sizes.length === 1 && sizes[0] === "U" && !colors.length)) out.push({ name: "Tamanho", values: sizes.map((value) => ({ value })) });
  return out;
}

/** Valores da variante, na ordem das opções. */
export function variantValues(v: CVariant, opts: COption[]): string[] {
  return opts.map((o) => v.options?.[o.name] ?? (isColorOption(o.name) ? v.color : isSizeOption(o.name) ? v.size : ""));
}

/** "Preto · Cropped · M" (tamanho por último, como a loja grava no pedido). */
export function valuesLabel(values: string[], opts: { name: string }[]) {
  const size = opts.findIndex((o) => isSizeOption(o.name));
  const parts = values.filter((v, i) => v && i !== size);
  if (size >= 0 && values[size]) parts.push(values[size] === "U" ? "Tamanho único" : values[size]);
  return parts.join(" · ") || "Padrão";
}

/** Todas as combinações dos valores (ordem da Shopify: a primeira opção varia por último). */
export function combos(opts: COption[]): string[][] {
  return opts.reduce<string[][]>((acc, o) => acc.flatMap((c) => o.values.map((v) => [...c, v.value])), [[]]);
}
export const comboKey = (values: string[]) => values.join("\u0001");

/** "12 em estoque para 6 variantes" e o tom (âmbar baixo, vermelho esgotado). */
export function stockSummary(p: Pick<CProduct, "variants">) {
  const vs = p.variants.filter((v) => !v.archived);
  const total = vs.reduce((n, v) => n + Math.max(0, v.stock), 0);
  const tone: "danger" | "warning" | "ok" = total === 0 ? "danger" : vs.some((v) => v.stock <= 0) || total <= 10 ? "warning" : "ok";
  const text = vs.length > 1 ? `${total} em estoque para ${vs.length} variantes` : `${total} em estoque`;
  return { total, count: vs.length, tone, text };
}

/** Margem e lucro por item (sobre o preço de venda). */
export function margin(priceCents: number, costCents: number | null | undefined) {
  if (costCents == null || !priceCents) return null;
  const profit = priceCents - costCents;
  return { profit, pct: (profit / priceCents) * 100 };
}

// ---------- Validação do que o editor manda ----------
const cents = (max = 10_000_00) => z.number().int().min(0).max(max);
const text = (max: number) => z.string().trim().max(max);
const HEX = /^#[0-9a-fA-F]{6}$/;
const imageUrl = z.string().trim().max(600).refine((u) => /^https:\/\//.test(u) || /^\/img\/[\w\-./]+$/.test(u), "Foto: use um endereço https:// ou envie o arquivo.");

export const ProductSchema = z.object({
  id: z.string().nullable(),
  name: text(120).min(2, "Dê um título ao produto."),
  subtitle: text(120),
  description: text(5000),
  slug: z.string().trim().max(80).refine((s) => s === "" || SLUG_RE.test(s), "Endereço: só letras minúsculas, números e hífen."),
  seoTitle: text(70),
  seoDescription: text(320),
  status: z.enum(["active", "draft", "archived"]),
  productType: text(60),
  tags: z.array(text(40).min(1)).max(30),
  badges: z.array(text(30).min(1)).max(4),
  featured: z.boolean(),
  priceCents: cents().min(100, "Preço mínimo de R$ 1,00."),
  compareAtCents: cents().nullable(),
  costCents: cents().nullable(),
  images: z.array(z.object({ url: imageUrl, alt: text(200), color: z.string().trim().max(60).nullable().optional() })).max(30),
  options: z.array(z.object({
    name: text(30).min(1, "Dê nome a cada opção (ex.: Cor, Tamanho, Estilo)."),
    values: z.array(z.object({ value: text(40).min(1, "Valor de opção vazio."), hex: z.string().regex(HEX).nullable().optional() })).min(1, "Cada opção precisa de pelo menos um valor.").max(30),
  })).max(MAX_OPTIONS, "No máximo 3 opções."),
  variants: z.array(z.object({
    id: z.string().max(80).nullable(),
    values: z.array(z.string()),
    sku: text(60),
    priceCents: cents().nullable(),
    compareAtCents: cents().nullable(),
    stock: z.number().int().min(0, "Estoque não pode ser negativo.").max(9999, "Estoque até 9999."),
    /** Estoque quando a tela abriu: só grava o estoque que mudou (não apaga venda feita no meio tempo). */
    stockWas: z.number().int().nullable(),
    image: z.string().trim().max(600).nullable(),
    barcode: text(40).nullable(),
  })).min(1, "O produto precisa de pelo menos uma variante.").max(MAX_VARIANTS, `No máximo ${MAX_VARIANTS} variantes.`),
  collections: z.array(z.string()).min(1, "Escolha pelo menos uma coleção (a primeira é a principal).").max(20),
  highlights: z.array(text(60).min(1)).max(8),
  details: z.array(z.object({ label: text(40).min(1), value: text(200).min(1) })).max(12),
  care: text(600),
});
export type ProductInput = z.infer<typeof ProductSchema>;

export const CollectionSchema = z.object({
  id: z.string().nullable(),
  name: text(80).min(2, "Dê um título à coleção."),
  slug: z.string().trim().max(60).refine((s) => s === "" || SLUG_RE.test(s), "Endereço: só letras minúsculas, números e hífen."),
  description: text(600),
  image: z.string().trim().max(600).refine((u) => u === "" || /^https:\/\//.test(u) || /^\/img\/[\w\-./]+$/.test(u), "Imagem: use https:// ou envie o arquivo."),
  position: z.number().int().min(-1000).max(1000),
  productIds: z.array(z.string()).max(500),
});
export type CollectionInput = z.infer<typeof CollectionSchema>;

/** Produto do cadastro → formulário do editor. */
export function toInput(p: CProduct | null, copy = false): ProductInput {
  if (!p) {
    return {
      id: null, name: "", subtitle: "", description: "", slug: "", seoTitle: "", seoDescription: "", status: "draft", productType: "",
      tags: [], badges: [], featured: false, priceCents: 0, compareAtCents: null, costCents: null, images: [], options: [],
      variants: [{ id: null, values: [], sku: "", priceCents: null, compareAtCents: null, stock: 0, stockWas: null, image: null, barcode: null }],
      collections: [], highlights: [], details: [], care: "",
    };
  }
  const opts = productOptions(p);
  return {
    id: copy ? null : p.id, name: copy ? `Cópia de ${p.name}`.slice(0, 120) : p.name, subtitle: p.subtitle, description: p.description,
    slug: copy ? "" : p.slug, seoTitle: p.seoTitle ?? "", seoDescription: p.seoDescription ?? "", status: copy ? "draft" : p.status,
    productType: p.productType ?? "", tags: p.tags, badges: p.badges, featured: p.featured, priceCents: p.priceCents,
    compareAtCents: p.compareAtCents, costCents: p.costCents ?? null, images: p.images.map((i) => ({ url: i.url, alt: i.alt, color: i.color ?? null })),
    options: opts.map((o) => ({ name: o.name, values: o.values.map((v) => ({ value: v.value, hex: v.hex ?? null })) })),
    variants: p.variants.filter((v) => !v.archived).map((v) => ({
      id: copy ? null : v.id, values: variantValues(v, opts), sku: copy ? "" : v.sku, priceCents: v.priceCents, compareAtCents: v.compareAtCents ?? null,
      stock: copy ? 0 : v.stock, stockWas: copy ? null : v.stock, image: v.image ?? null, barcode: copy ? null : v.barcode ?? null,
    })),
    collections: p.collections?.length ? [p.categorySlug, ...p.collections.filter((c) => c !== p.categorySlug)] : [p.categorySlug],
    highlights: p.highlights, details: p.details, care: p.care,
  };
}

/** Endereço da foto nas telas do OS (base vem de photoBase() no servidor: "local", "https://loja..." ou ""). */
export function photoSrc(url: string | null | undefined, base: string, thumb = false) {
  if (!url) return "";
  if (/^https:\/\//.test(url)) return url;
  // Fotos do catálogo semente têm a versão -800 ao lado; as enviadas pelo OS não.
  const u = thumb && url.startsWith("/img/produtos/") ? url.replace("-1600.", "-800.") : url;
  if (base === "local") return `/loja/midia/foto?u=${encodeURIComponent(u)}`;
  return base ? `${base}${u}` : "";
}
