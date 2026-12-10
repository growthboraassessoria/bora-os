// Carrega o que a ficha do produto precisa (novo ou existente) e monta o editor.
import { notFound } from "next/navigation";
import { requirePerm } from "@/lib/auth";
import { photoBase, readCatalog } from "@/lib/loja/catalog";
import { toInput } from "@/lib/loja/catalog-types";
import { LojaError } from "../parts";
import { ProductEditor } from "./ProductEditor";

export async function EditorPage({ id, saved }: { id: string | null; saved: string | undefined }) {
  const a = await requirePerm("loja.dashboard.read");
  let cat;
  try {
    cat = await readCatalog();
  } catch (e) {
    return <LojaError error={e} />;
  }
  const p = id ? cat.products.find((x) => x.id === id) : null;
  if (id && !p) notFound();
  const types = [...new Set(cat.products.map((x) => x.productType ?? "").filter(Boolean))].sort();
  const storeUrl = (process.env.LOJA_PUBLIC_URL ?? "").replace(/\/$/, "");
  return (
    <ProductEditor
      key={`${id ?? "novo"}:${saved ?? ""}`}
      initial={toInput(p ?? null)}
      collections={cat.collections.map((c) => ({ slug: c.slug, name: c.name }))}
      types={types}
      base={photoBase()}
      storeUrl={/^https?:\/\//.test(storeUrl) ? storeUrl : ""}
      soldIds={p ? p.variants.filter((v) => cat.sold.has(v.id)).map((v) => v.id) : []}
      saved={!!saved}
      canEdit={a.perms.has("loja.catalog.manage")}
    />
  );
}
