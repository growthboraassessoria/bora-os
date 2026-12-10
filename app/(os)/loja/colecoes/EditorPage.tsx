// Carrega o que a ficha da coleção precisa (nova ou existente).
import { notFound } from "next/navigation";
import { requirePerm } from "@/lib/auth";
import { photoBase, readCatalog } from "@/lib/loja/catalog";
import type { CollectionInput } from "@/lib/loja/catalog-types";
import { LojaError } from "../parts";
import { CollectionEditor } from "./CollectionEditor";

export async function CollectionPage({ id, saved }: { id: string | null; saved: string | undefined }) {
  const a = await requirePerm("loja.dashboard.read");
  let cat;
  try {
    cat = await readCatalog();
  } catch (e) {
    return <LojaError error={e} />;
  }
  const c = id ? cat.collections.find((x) => x.id === id) : null;
  if (id && !c) notFound();
  const initial: CollectionInput = c
    ? {
        id: c.id, name: c.name, slug: c.slug, description: c.description, image: c.image, position: c.position,
        productIds: cat.products.filter((p) => p.collections?.includes(c.slug)).sort((x, y) => (x.collectionPos?.[c.slug] ?? 0) - (y.collectionPos?.[c.slug] ?? 0)).map((p) => p.id),
      }
    : { id: null, name: "", slug: "", description: "", image: "", position: Math.max(0, ...cat.collections.map((x) => x.position)) + 1, productIds: [] };
  const storeUrl = (process.env.LOJA_PUBLIC_URL ?? "").replace(/\/$/, "");
  return (
    <CollectionEditor
      key={`${id ?? "nova"}:${saved ?? ""}`}
      initial={initial}
      products={cat.products.map((p) => ({ id: p.id, name: p.name, status: p.status, image: p.images[0]?.url ?? "", main: p.categorySlug }))}
      base={photoBase()}
      canEdit={a.perms.has("loja.catalog.manage")}
      saved={!!saved}
      storeUrl={/^https?:\/\//.test(storeUrl) ? storeUrl : ""}
    />
  );
}
