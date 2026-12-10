// Modo local (sem banco): o cadastro de produtos e coleções fica na chave "catalog" do .data/loja.json da loja local.
// Mesmo formato e mesma regra da loja (projetos/loja-bora/lib/catalog-merge.ts): mudou aqui, muda lá.
//   products            produtos novos e editados (produto completo, por id; variantes removidas e já vendidas ficam com archived)
//   removed             produtos excluídos (ids)
//   collections         coleções novas e editadas (por id)
//   removedCollections  coleções excluídas (ids)
//   links               vínculo coleção → produtos, na ordem (presente = vale; ausente = vem da categoria e das etiquetas)
// Sem banco, nada de "server-only" aqui: o store.ts (snapshot) também usa.
import type { CCollection, CProduct } from "./catalog-types";

export type LocalCatalog = {
  products?: Record<string, CProduct>;
  removed?: string[];
  collections?: Record<string, CCollection>;
  removedCollections?: string[];
  links?: Record<string, string[]>;
};

/** Produto do seed.json da loja (gerado por scripts/gen-seed-sql.mjs) com valores padrão no que faltar. */
export function seedProduct(p: Partial<CProduct> & { id: string; image?: string }): CProduct {
  return {
    id: p.id, slug: p.slug ?? p.id, name: p.name ?? p.id, subtitle: p.subtitle ?? "", description: p.description ?? "", categorySlug: p.categorySlug ?? "",
    priceCents: Number(p.priceCents ?? 0), compareAtCents: p.compareAtCents ?? null, badges: p.badges ?? [], tags: p.tags ?? [], featured: !!p.featured,
    highlights: p.highlights ?? [], details: p.details ?? [], care: p.care ?? "", images: p.images ?? (p.image ? [{ url: p.image, alt: "" }] : []),
    variants: (p.variants ?? []).map((v, i) => ({ ...v, colorHex: v.colorHex ?? "#000000", color: v.color ?? "", size: v.size ?? "", priceCents: v.priceCents ?? null, position: v.position ?? i })),
    position: Number(p.position ?? 0), status: p.status === "draft" || p.status === "archived" ? p.status : "active",
    options: p.options, productType: p.productType ?? "", costCents: p.costCents ?? null, seoTitle: p.seoTitle ?? "", seoDescription: p.seoDescription ?? "",
  };
}

export function seedLinks(products: CProduct[], collections: CCollection[]) {
  const links: Record<string, string[]> = {};
  const byPos = [...products].sort((a, b) => a.position - b.position);
  for (const c of collections) links[c.slug] = byPos.filter((p) => p.categorySlug === c.slug || p.tags.includes(c.slug)).map((p) => p.id);
  return links;
}

export function mergeCatalog(seedProducts: CProduct[], seedCollections: CCollection[], cat?: LocalCatalog | null) {
  const gone = new Set(cat?.removed ?? []);
  const goneCol = new Set(cat?.removedCollections ?? []);
  const over = cat?.products ?? {};
  const cols = cat?.collections ?? {};
  const collections = [
    ...seedCollections.filter((c) => !goneCol.has(c.id)).map((c) => cols[c.id] ?? c),
    ...Object.values(cols).filter((c) => !seedCollections.some((s) => s.id === c.id) && !goneCol.has(c.id)),
  ].sort((a, b) => a.position - b.position);
  const merged = [
    ...seedProducts.filter((p) => !gone.has(p.id)).map((p) => over[p.id] ?? p),
    ...Object.values(over).filter((p) => !seedProducts.some((s) => s.id === p.id) && !gone.has(p.id)),
  ];
  const links = cat?.links ?? seedLinks(merged, collections);
  const products = merged.map((p) => {
    const inCols: string[] = [];
    const pos: Record<string, number> = {};
    for (const c of collections) {
      const i = (links[c.slug] ?? []).indexOf(p.id);
      if (i >= 0) {
        inCols.push(c.slug);
        pos[c.slug] = i;
      }
    }
    return { ...p, collections: inCols, collectionPos: pos };
  }).sort((a, b) => a.position - b.position);
  return { products, collections, links };
}
