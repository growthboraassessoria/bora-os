// Cadastro de produtos e coleções da BORA Store (Loja → Produtos / Coleções), no padrão da Shopify.
// Produção: schema "loja" (service_role; quem chama já conferiu a permissão). Precisa da migration 0032.
// Desenvolvimento (LOJA_LOCAL_DIR): lê o seed.json da loja local e grava as mudanças na chave "catalog" do .data/loja.json,
// que a loja local também lê (lib/catalog-merge.ts dos dois lados). Estoque continua na chave "stock", como no resto do OS.
import "server-only";
import { cache } from "react";
import { randomBytes } from "node:crypto";
import { adminClient } from "@/lib/supabase/admin";
import { lojaMode, lojaUrl, sb } from "./store";
import { mergeCatalog, seedLinks, seedProduct, type LocalCatalog } from "./catalog-merge";
import {
  isColorOption, isSizeOption, productOptions, slugify, comboKey, toInput,
  type CCollection, type CImage, type COption, type CProduct, type CVariant, type CollectionInput, type ProductInput,
} from "./catalog-types";

export type Catalog = { mode: "supabase" | "local"; products: CProduct[]; collections: CCollection[]; sold: Set<string> };

type Row = Record<string, unknown>;
const s = (v: unknown) => (v == null ? "" : String(v));
const nn = (v: unknown) => (v == null ? null : Number(v));
const RESERVED = new Set(["novo", "nova"]);

/** Endereço das fotos para as telas do OS: https direto; caminho da loja via LOJA_PUBLIC_URL (https) ou, no modo local, pela rota /loja/midia/foto. */
export function photoBase(): string {
  if (lojaMode() === "local") return "local";
  return lojaUrl();
}

// =============================== Leitura ===============================
export const readCatalog = cache(async (): Promise<Catalog> => (lojaMode() === "local" ? localRead() : supabaseRead()));

export async function getProduct(id: string) {
  return (await readCatalog()).products.find((p) => p.id === id) ?? null;
}

async function all<T = Row>(q: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await q(from, from + 999);
    if (error) throw new Error(error.message);
    const list = (data as T[]) ?? [];
    out.push(...list);
    if (list.length < 1000) break;
  }
  return out;
}

function variantFromRow(y: Row): CVariant {
  const opts = y.options && typeof y.options === "object" && Object.keys(y.options as object).length ? (y.options as Record<string, string>) : undefined;
  return {
    id: s(y.id), sku: s(y.sku), color: s(y.color), colorHex: s(y.color_hex) || "#000000", size: s(y.size), stock: Number(y.stock ?? 0),
    priceCents: nn(y.price_cents), position: Number(y.position ?? 0), options: opts, image: (y.image as string) ?? null,
    compareAtCents: nn(y.compare_at_cents), barcode: (y.barcode as string) ?? null, archived: !!y.archived,
  };
}

async function supabaseRead(): Promise<Catalog> {
  const db = sb();
  const [p, v, im, cat, links, sold] = await Promise.all([
    all((a, b) => db.from("products").select("*").order("position").range(a, b)),
    all((a, b) => db.from("product_variants").select("*").order("position").range(a, b)),
    all((a, b) => db.from("product_images").select("*").order("position").range(a, b)),
    all((a, b) => db.from("categories").select("*").order("position").range(a, b)),
    // Sem a migration 0032 a tabela não existe: vale a categoria principal + etiquetas.
    all((a, b) => db.from("product_collections").select("product_id,collection_slug,position").range(a, b)).catch(() => null),
    all<{ variant_id: string }>((a, b) => db.from("order_items").select("variant_id").range(a, b)),
  ]);
  const collections: CCollection[] = cat.map((c) => ({ id: s(c.id), slug: s(c.slug), name: s(c.name), description: s(c.description), image: s(c.image), position: Number(c.position ?? 0) }));
  const products: CProduct[] = p.map((x) => {
    const options = Array.isArray(x.options) && x.options.length ? (x.options as COption[]) : undefined;
    const own = links?.filter((l) => l.product_id === x.id) ?? [];
    const base: CProduct = {
      id: s(x.id), slug: s(x.slug), name: s(x.name), subtitle: s(x.subtitle), description: s(x.description), categorySlug: s(x.category_slug),
      priceCents: Number(x.price_cents), compareAtCents: nn(x.compare_at_cents), badges: (x.badges as string[]) ?? [], tags: (x.tags as string[]) ?? [],
      featured: !!x.featured, highlights: (x.highlights as string[]) ?? [], details: (x.details as CProduct["details"]) ?? [], care: s(x.care),
      images: im.filter((i) => i.product_id === x.id).map((i) => ({ url: s(i.url), alt: s(i.alt), color: (i.color as string) ?? null })),
      variants: v.filter((y) => y.product_id === x.id).map(variantFromRow),
      position: Number(x.position ?? 0), status: (s(x.status) || "active") as CProduct["status"],
      options, productType: s(x.product_type), costCents: nn(x.cost_cents), seoTitle: s(x.seo_title), seoDescription: s(x.seo_description),
    };
    if (own.length) {
      base.collections = collections.filter((c) => own.some((l) => l.collection_slug === c.slug)).map((c) => c.slug);
      base.collectionPos = Object.fromEntries(own.map((l) => [s(l.collection_slug), Number(l.position)]));
    } else {
      base.collections = collections.filter((c) => c.slug === base.categorySlug || base.tags.includes(c.slug)).map((c) => c.slug);
      base.collectionPos = {};
    }
    return base;
  });
  return { mode: "supabase", products, collections, sold: new Set(sold.map((r) => s(r.variant_id))) };
}

// ---------- Modo local ----------
type LocalDb = { stock: Record<string, number>; orders: { items: { variantId: string }[] }[]; catalog?: LocalCatalog } & Record<string, unknown>;
type Seed = { products: (Partial<CProduct> & { id: string })[]; categories?: CCollection[] };
const fsSync = () => import(/* turbopackIgnore: true */ "node:fs") as Promise<typeof import("node:fs")>;
const dir = () => (process.env.LOJA_LOCAL_DIR ?? ".").replace(/\/+$/, "");
const file = () => `${dir()}/.data/loja.json`;

async function readLocal(): Promise<{ d: LocalDb; seed: { products: CProduct[]; collections: CCollection[] } }> {
  const f = await fsSync();
  let raw = "";
  try {
    raw = f.readFileSync(file(), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  const d = (raw ? JSON.parse(raw) : { stock: {}, orders: [], newsletter: [], seq: 1000 }) as LocalDb;
  const seed = JSON.parse(f.readFileSync(`${dir()}/supabase/seed.json`, "utf8")) as Seed;
  return {
    d,
    seed: {
      products: seed.products.map(seedProduct),
      collections: (seed.categories ?? []).map((c, i) => ({ id: c.id ?? c.slug, slug: c.slug, name: c.name, description: c.description ?? "", image: c.image ?? "", position: c.position ?? i })),
    },
  };
}

function localView(d: LocalDb, seed: { products: CProduct[]; collections: CCollection[] }): Catalog {
  const m = mergeCatalog(seed.products, seed.collections, d.catalog);
  const stock = d.stock ?? {};
  return {
    mode: "local",
    products: m.products.map((p) => ({ ...p, variants: p.variants.map((v) => ({ ...v, stock: stock[v.id] ?? v.stock })) })),
    collections: m.collections,
    sold: new Set((d.orders ?? []).flatMap((o) => o.items.map((i) => i.variantId))),
  };
}

async function localRead(): Promise<Catalog> {
  const { d, seed } = await readLocal();
  return localView(d, seed);
}

let queue: Promise<unknown> = Promise.resolve();
/** Lê, altera e grava o .data/loja.json de uma vez (temporário + rename), como a loja faz no mesmo arquivo. */
function withLocal<T>(fn: (d: LocalDb, cat: LocalCatalog, view: Catalog) => T): Promise<T> {
  const run = queue.then(async () => {
    const f = await fsSync();
    const { d, seed } = await readLocal();
    const view = localView(d, seed);
    // Primeira gravação: os vínculos produto ↔ coleção passam a valer pelo arquivo.
    const cat: LocalCatalog = (d.catalog ??= {});
    cat.links ??= seedLinks(view.products, view.collections);
    d.stock ??= {};
    const out = fn(d, cat, view);
    f.mkdirSync(`${dir()}/.data`, { recursive: true });
    const tmp = `${file()}.${process.pid}.cat.tmp`;
    f.writeFileSync(tmp, JSON.stringify(d, null, 2));
    f.renameSync(tmp, file());
    return out;
  });
  queue = run.catch(() => undefined);
  return run;
}

// =============================== Montagem do produto ===============================
function unique(base: string, taken: (x: string) => boolean) {
  let id = base;
  for (let n = 2; taken(id) || RESERVED.has(id); n++) id = `${base}-${n}`;
  return id;
}
const code = (v: string) => slugify(v, 8) || "x";

type Built = {
  product: CProduct;
  /** Estoque a gravar (variantes novas e as que a pessoa mudou). */
  stock: Record<string, number>;
  /** Variantes que saíram: sem venda são apagadas; com venda ficam arquivadas. */
  drop: string[];
  archive: string[];
};

/** Confere e monta o produto a partir do formulário. Regras iguais nos dois modos. */
function build(input: ProductInput, cat: Catalog): Built {
  const existing = input.id ? cat.products.find((p) => p.id === input.id) ?? null : null;
  if (input.id && !existing) throw new Error("nao_encontrado");
  const others = cat.products.filter((p) => p.id !== existing?.id);

  // Opções: nomes e valores sem repetição; código de cor só na opção Cor.
  const options: COption[] = input.options.map((o) => ({
    name: o.name.trim(),
    values: o.values.map((v) => ({ value: v.value.trim(), ...(isColorOption(o.name) && v.hex ? { hex: v.hex.toLowerCase() } : {}) })),
  }));
  const names = options.map((o) => o.name.toLowerCase());
  if (new Set(names).size !== names.length) throw new Error("catalogo: opcao_repetida");
  for (const o of options) if (new Set(o.values.map((v) => v.value.toLowerCase())).size !== o.values.length) throw new Error(`catalogo: valor_repetido:${o.name}`);

  const name = input.name.trim();
  const id = existing?.id ?? unique(slugify(name, 60) || "produto", (x) => cat.products.some((p) => p.id === x));
  let slug = input.slug.trim() || existing?.slug || slugify(name, 80) || id;
  if (others.some((p) => p.slug === slug)) {
    if (input.slug.trim()) throw new Error("catalogo: slug_repetido");
    slug = unique(slug, (x) => others.some((p) => p.slug === x));
  }

  const price = input.priceCents;
  if (input.compareAtCents != null && input.compareAtCents <= price) throw new Error("catalogo: comparativo");

  const urls = new Set<string>();
  const colorOpt = options.find((o) => isColorOption(o.name));
  const sizeOpt = options.find((o) => isSizeOption(o.name));
  const images: CImage[] = input.images.filter((i) => !urls.has(i.url) && urls.add(i.url)).map((i) => ({
    url: i.url, alt: i.alt.trim(), color: i.color && colorOpt?.values.some((v) => v.value === i.color) ? i.color : null,
  }));

  // Variantes: cada combinação uma vez, com valores que existem nas opções.
  if (!options.length && input.variants.length !== 1) throw new Error("catalogo: variantes_sem_opcao");
  const seen = new Set<string>();
  const allIds = new Set(cat.products.flatMap((p) => p.variants.map((v) => v.id)));
  const skuOwner = new Map(others.flatMap((p) => p.variants.map((v) => [v.sku.toUpperCase(), p.name] as const)));
  const mySkus = new Set<string>();
  const prev = new Map((existing?.variants ?? []).map((v) => [v.id, v]));
  const prevOpts = existing ? productOptions(existing) : [];
  const prevByKey = new Map((existing?.variants ?? []).map((v) => [comboKey(prevOpts.map((o) => v.options?.[o.name] ?? (isColorOption(o.name) ? v.color : isSizeOption(o.name) ? v.size : ""))), v]));
  const stock: Record<string, number> = {};
  const used = new Set<string>();

  const variants: CVariant[] = input.variants.map((iv, n) => {
    if (iv.values.length !== options.length) throw new Error("catalogo: variante_incompleta");
    iv.values.forEach((val, i) => { if (!options[i].values.some((x) => x.value === val.trim())) throw new Error("catalogo: variante_valor"); });
    const values = iv.values.map((x) => x.trim());
    const key = comboKey(values);
    if (seen.has(key)) throw new Error("catalogo: variante_repetida");
    seen.add(key);
    // Mantém o id da variante (os pedidos apontam para ele); variante arquivada com a mesma combinação volta.
    let vid = iv.id && prev.has(iv.id) && !used.has(iv.id) ? iv.id : null;
    if (!vid) {
      const back = prevByKey.get(key);
      if (back && !used.has(back.id) && !input.variants.some((x) => x.id === back.id)) vid = back.id;
    }
    if (!vid) vid = unique([id.slice(0, 28), ...values.map(code)].join("-").slice(0, 70), (x) => allIds.has(x) || used.has(x));
    used.add(vid);
    allIds.add(vid);
    const sku = (iv.sku.trim() || prev.get(vid)?.sku || vid).toUpperCase();
    if (mySkus.has(sku)) throw new Error("catalogo: sku_repetido");
    if (skuOwner.has(sku)) throw new Error(`catalogo: sku_de_outro:${skuOwner.get(sku)}`);
    mySkus.add(sku);
    const opt: Record<string, string> = Object.fromEntries(options.map((o, i) => [o.name, values[i]]));
    const color = colorOpt ? opt[colorOpt.name] : "";
    const hex = colorOpt?.values.find((x) => x.value === color)?.hex || prev.get(vid)?.colorHex || "#000000";
    const own = iv.priceCents ?? price;
    if (iv.compareAtCents != null && iv.compareAtCents <= own) throw new Error("catalogo: comparativo_variante");
    const old = prev.get(vid);
    if (!old || old.archived || iv.stockWas == null || iv.stock !== iv.stockWas) stock[vid] = iv.stock;
    return {
      id: vid, sku, color, colorHex: hex, size: sizeOpt ? opt[sizeOpt.name] : options.length ? "" : "U",
      priceCents: iv.priceCents, stock: stock[vid] ?? old?.stock ?? iv.stock, position: n,
      options: opt, image: iv.image && urls.has(iv.image) ? iv.image : null, compareAtCents: iv.compareAtCents, barcode: iv.barcode?.trim() || null,
    };
  });

  const drop: string[] = [];
  const archive: string[] = [];
  const kept: CVariant[] = [];
  for (const v of existing?.variants ?? []) {
    if (used.has(v.id)) continue;
    if (cat.sold.has(v.id)) {
      archive.push(v.id);
      kept.push({ ...v, archived: true, stock: 0, position: 1000 + kept.length });
    } else if (!v.archived) drop.push(v.id);
  }

  const slugs = new Set(cat.collections.map((c) => c.slug));
  const collections = [...new Set(input.collections)].filter((c) => slugs.has(c));
  if (!collections.length) throw new Error("catalogo: sem_colecao");

  const clean = (a: string[]) => [...new Set(a.map((x) => x.trim()).filter(Boolean))];
  const product: CProduct = {
    id, slug, name, subtitle: input.subtitle.trim(), description: input.description.trim(), categorySlug: collections[0],
    priceCents: price, compareAtCents: input.compareAtCents, badges: clean(input.badges), tags: clean(input.tags), featured: input.featured,
    highlights: clean(input.highlights), details: input.details.map((x) => ({ label: x.label.trim(), value: x.value.trim() })), care: input.care.trim(),
    images, variants: [...variants, ...kept], position: existing?.position ?? Math.max(0, ...cat.products.map((p) => p.position)) + 1,
    status: input.status, options, productType: input.productType.trim(), costCents: input.costCents,
    seoTitle: input.seoTitle.trim(), seoDescription: input.seoDescription.trim(), collections,
  };
  return { product, stock, drop, archive };
}

// =============================== Gravação ===============================
const productRow = (p: CProduct) => ({
  id: p.id, slug: p.slug, name: p.name, subtitle: p.subtitle, description: p.description, category_slug: p.categorySlug,
  price_cents: p.priceCents, compare_at_cents: p.compareAtCents, status: p.status, badges: p.badges, tags: p.tags, featured: p.featured,
  highlights: p.highlights, details: p.details, care: p.care, position: p.position, options: p.options ?? [], product_type: p.productType ?? "",
  cost_cents: p.costCents ?? null, seo_title: p.seoTitle ?? "", seo_description: p.seoDescription ?? "", updated_at: new Date().toISOString(),
});
const variantRow = (p: CProduct, v: CVariant) => ({
  product_id: p.id, sku: v.sku, color: v.color, color_hex: v.colorHex, size: v.size, price_cents: v.priceCents, position: v.position ?? 0,
  options: v.options ?? {}, image: v.image ?? null, compare_at_cents: v.compareAtCents ?? null, barcode: v.barcode ?? null, archived: !!v.archived,
});
const err = (e: { message: string } | null) => {
  if (e) throw new Error(e.message);
};

/** Cria (input.id = null) ou salva o produto inteiro. Devolve o id e o que mudou de preço (para a confirmação). */
export async function saveProduct(input: ProductInput): Promise<{ id: string; created: boolean; archivedVariants: number }> {
  if (lojaMode() === "local") {
    return withLocal((d, cat, view) => {
      const b = build(input, view);
      (cat.products ??= {})[b.product.id] = { ...b.product, collections: undefined, collectionPos: undefined };
      cat.removed = (cat.removed ?? []).filter((x) => x !== b.product.id);
      for (const [vid, n] of Object.entries(b.stock)) d.stock[vid] = n;
      for (const vid of b.archive) d.stock[vid] = 0;
      for (const vid of b.drop) delete d.stock[vid];
      setLinks(cat, b.product.id, b.product.collections ?? []);
      return { id: b.product.id, created: !input.id, archivedVariants: b.archive.length };
    });
  }
  const view = await supabaseRead();
  const b = build(input, view);
  const db = sb();
  const p = b.product;
  err((await db.from("products").upsert(productRow(p), { onConflict: "id" })).error);
  err((await db.from("product_images").delete().eq("product_id", p.id)).error);
  if (p.images.length) err((await db.from("product_images").insert(p.images.map((i, n) => ({ product_id: p.id, url: i.url, alt: i.alt, color: i.color ?? null, position: n })))).error);
  if (b.drop.length) err((await db.from("product_variants").delete().in("id", b.drop)).error);
  if (b.archive.length) err((await db.from("product_variants").update({ archived: true, stock: 0 }).in("id", b.archive)).error);
  const old = new Set(view.products.find((x) => x.id === p.id)?.variants.map((v) => v.id) ?? []);
  const live = p.variants.filter((v) => !v.archived);
  const fresh = live.filter((v) => !old.has(v.id));
  // Atualiza uma a uma: o estoque só entra quando a pessoa mudou (não apaga venda feita enquanto a tela estava aberta).
  await Promise.all(live.filter((v) => old.has(v.id)).map(async (v) => {
    const row = { ...variantRow(p, v), ...(v.id in b.stock ? { stock: b.stock[v.id] } : {}) };
    err((await db.from("product_variants").update(row).eq("id", v.id)).error);
  }));
  if (fresh.length) err((await db.from("product_variants").insert(fresh.map((v) => ({ id: v.id, ...variantRow(p, v), stock: b.stock[v.id] ?? 0 })))).error);
  await dbLinks(p.id, p.collections ?? []);
  return { id: p.id, created: !input.id, archivedVariants: b.archive.length };
}

/** Coloca o produto nas coleções dadas: as que já tinham mantêm a posição; as novas entram no fim. */
function setLinks(cat: LocalCatalog, productId: string, slugs: string[]) {
  const links = (cat.links ??= {});
  for (const k of Object.keys(links)) if (!slugs.includes(k)) links[k] = links[k].filter((x) => x !== productId);
  for (const k of slugs) if (!(links[k] ??= []).includes(productId)) links[k].push(productId);
}

async function dbLinks(productId: string, slugs: string[]) {
  const db = sb();
  const { data, error } = await db.from("product_collections").select("collection_slug").eq("product_id", productId);
  err(error);
  const have = new Set((data ?? []).map((r) => s(r.collection_slug)));
  const out = [...have].filter((x) => !slugs.includes(x));
  if (out.length) err((await db.from("product_collections").delete().eq("product_id", productId).in("collection_slug", out)).error);
  for (const slug of slugs.filter((x) => !have.has(x))) {
    const { data: last } = await db.from("product_collections").select("position").eq("collection_slug", slug).order("position", { ascending: false }).limit(1);
    err((await db.from("product_collections").insert({ product_id: productId, collection_slug: slug, position: Number(last?.[0]?.position ?? -1) + 1 })).error);
  }
}

/** Cópia em rascunho, com estoque zerado e SKUs novos. */
export async function duplicateProduct(id: string) {
  const p = await getProduct(id);
  if (!p) throw new Error("nao_encontrado");
  return saveProduct(toInput(p, true));
}

/** Sem venda: exclui. Com venda: arquiva (os pedidos continuam apontando para as variantes). */
export async function removeProduct(id: string): Promise<"deleted" | "archived"> {
  if (lojaMode() === "local") {
    return withLocal((d, cat, view) => {
      const p = view.products.find((x) => x.id === id);
      if (!p) throw new Error("nao_encontrado");
      if (p.variants.some((v) => view.sold.has(v.id))) {
        (cat.products ??= {})[id] = { ...p, status: "archived", collections: undefined, collectionPos: undefined };
        return "archived" as const;
      }
      delete cat.products?.[id];
      cat.removed = [...new Set([...(cat.removed ?? []), id])];
      for (const v of p.variants) delete d.stock[v.id];
      setLinks(cat, id, []);
      return "deleted" as const;
    });
  }
  const db = sb();
  const { count, error } = await db.from("order_items").select("id", { count: "exact", head: true }).eq("product_id", id);
  err(error);
  if ((count ?? 0) > 0) {
    err((await db.from("products").update({ status: "archived", updated_at: new Date().toISOString() }).eq("id", id)).error);
    return "archived";
  }
  err((await db.from("products").delete().eq("id", id)).error);
  return "deleted";
}

// ---------- Coleções ----------
export async function saveCollection(input: CollectionInput): Promise<{ id: string; created: boolean }> {
  const view = await readCatalog();
  const existing = input.id ? view.collections.find((c) => c.id === input.id) ?? null : null;
  if (input.id && !existing) throw new Error("nao_encontrado");
  const name = input.name.trim();
  let slug = input.slug.trim() || existing?.slug || slugify(name, 60);
  if (!slug) throw new Error("catalogo: slug_vazio");
  const others = view.collections.filter((c) => c.id !== existing?.id);
  if (others.some((c) => c.slug === slug)) {
    if (input.slug.trim()) throw new Error("catalogo: slug_colecao_repetido");
    slug = unique(slug, (x) => others.some((c) => c.slug === x));
  }
  const id = existing?.id ?? unique(slug, (x) => view.collections.some((c) => c.id === x));
  const ids = [...new Set(input.productIds)].filter((x) => view.products.some((p) => p.id === x));
  // A coleção principal de um produto não sai dele por aqui (troque a principal no produto).
  const main = view.products.filter((p) => existing && p.categorySlug === existing.slug && !ids.includes(p.id));
  if (main.length) throw new Error(`catalogo: principal:${main[0].name}`);
  const col: CCollection = { id, slug, name, description: input.description.trim(), image: input.image.trim(), position: input.position };

  if (lojaMode() === "local") {
    return withLocal((_d, cat) => {
      (cat.collections ??= {})[id] = col;
      cat.removedCollections = (cat.removedCollections ?? []).filter((x) => x !== id);
      const links = (cat.links ??= {});
      if (existing && existing.slug !== slug) {
        // Endereço novo: leva junto os vínculos e a coleção principal dos produtos (como o "on update cascade" do banco).
        delete links[existing.slug];
        for (const p of view.products.filter((x) => x.categorySlug === existing.slug)) (cat.products ??= {})[p.id] = { ...(cat.products?.[p.id] ?? p), categorySlug: slug, collections: undefined, collectionPos: undefined };
      }
      links[slug] = ids;
      return { id, created: !existing };
    });
  }
  const db = sb();
  if (existing) err((await db.from("categories").update({ slug, name: col.name, description: col.description, image: col.image, position: col.position }).eq("id", id)).error);
  else err((await db.from("categories").insert(col)).error);
  err((await db.from("product_collections").delete().eq("collection_slug", slug)).error);
  if (ids.length) err((await db.from("product_collections").insert(ids.map((pid, n) => ({ product_id: pid, collection_slug: slug, position: n })))).error);
  return { id, created: !existing };
}

/** Exclui a coleção (os produtos continuam). Não deixa excluir a coleção principal de algum produto. */
export async function removeCollection(id: string) {
  const view = await readCatalog();
  const c = view.collections.find((x) => x.id === id);
  if (!c) throw new Error("nao_encontrado");
  const main = view.products.filter((p) => p.categorySlug === c.slug);
  if (main.length) throw new Error(`catalogo: principal_excluir:${main.length}`);
  if (lojaMode() === "local") {
    return withLocal((_d, cat) => {
      delete cat.collections?.[id];
      cat.removedCollections = [...new Set([...(cat.removedCollections ?? []), id])];
      delete cat.links?.[c.slug];
    });
  }
  err((await sb().from("categories").delete().eq("id", id)).error);
}

// ---------- Fotos ----------
export const IMAGE_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif", "image/gif": "gif" };
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const BUCKET = "loja-produtos";

/** Confere pelos primeiros bytes que é mesmo uma imagem do tipo dito. */
export function sniff(buf: Uint8Array): string | null {
  const h = (n: number) => buf[n];
  if (h(0) === 0xff && h(1) === 0xd8 && h(2) === 0xff) return "image/jpeg";
  if (h(0) === 0x89 && h(1) === 0x50 && h(2) === 0x4e && h(3) === 0x47) return "image/png";
  if (String.fromCharCode(...buf.slice(0, 4)) === "RIFF" && String.fromCharCode(...buf.slice(8, 12)) === "WEBP") return "image/webp";
  if (String.fromCharCode(...buf.slice(4, 8)) === "ftyp" && /avi[fs]/.test(String.fromCharCode(...buf.slice(8, 12)))) return "image/avif";
  if (String.fromCharCode(...buf.slice(0, 3)) === "GIF") return "image/gif";
  return null;
}

/** Grava a foto e devolve o endereço que vai para o cadastro. */
export async function storeImage(buf: Uint8Array, name: string): Promise<{ url: string; path: string }> {
  const type = sniff(buf);
  if (!type) throw new Error("catalogo: foto_tipo");
  if (buf.byteLength > MAX_IMAGE_BYTES) throw new Error("catalogo: foto_grande");
  const ext = IMAGE_TYPES[type];
  const d = new Date();
  const file = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}-${randomBytes(5).toString("hex")}-${slugify(name.replace(/\.[a-z0-9]+$/i, ""), 40) || "foto"}.${ext}`;
  if (lojaMode() === "local") {
    const f = await fsSync();
    const folder = `${dir()}/public/img/uploads`;
    f.mkdirSync(folder, { recursive: true });
    f.writeFileSync(`${folder}/${file}`, buf);
    return { url: `/img/uploads/${file}`, path: file };
  }
  const path = `produtos/${file}`;
  const storage = adminClient().storage.from(BUCKET);
  const { error } = await storage.upload(path, buf, { contentType: type, upsert: false, cacheControl: "31536000" });
  if (error) throw new Error(/bucket|not found/i.test(error.message) ? "catalogo: sem_bucket" : error.message);
  return { url: storage.getPublicUrl(path).data.publicUrl, path };
}

/** Foto da loja local (modo local): caminho seguro dentro de public/img. */
export async function readLocalPhoto(u: string): Promise<{ buf: Buffer; type: string } | null> {
  if (lojaMode() !== "local" || !/^\/img\/[\w\-/]+\.(webp|png|jpe?g|avif|gif)$/i.test(u) || u.includes("..")) return null;
  try {
    const buf = (await fsSync()).readFileSync(`${dir()}/public${u}`);
    return { buf, type: sniff(buf) ?? "application/octet-stream" };
  } catch {
    return null;
  }
}
