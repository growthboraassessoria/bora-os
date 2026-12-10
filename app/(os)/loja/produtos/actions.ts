"use server";
// Produtos e coleções: criar, salvar, duplicar, arquivar e excluir. Exige loja.catalog.manage e vai para a auditoria.
// Mudar preço de produto que já existe pede o código do autenticador (como a edição rápida de preço).
import { revalidatePath } from "next/cache";
import { actionAuth, assertStepUp } from "@/lib/auth";
import type { ActionResult } from "@/lib/errors";
import * as catalog from "@/lib/loja/catalog";
import { CollectionSchema, ProductSchema } from "@/lib/loja/catalog-types";
import { audit, lojaFail } from "@/lib/loja/kit";

const done = () => revalidatePath("/loja", "layout");

const MAP: [RegExp, string][] = [
  [/catalogo: slug_repetido/, "Já existe outro produto com esse endereço (slug)."],
  [/catalogo: slug_colecao_repetido/, "Já existe outra coleção com esse endereço."],
  [/catalogo: slug_vazio/, "Dê um endereço à coleção."],
  [/catalogo: opcao_repetida/, "Duas opções com o mesmo nome. Use nomes diferentes (ex.: Cor, Tamanho, Estilo)."],
  [/catalogo: valor_repetido:(.+)/, "A opção $1 tem valores repetidos."],
  [/catalogo: comparativo_variante/, "O preço comparativo (\"de\") de cada variante precisa ser maior que o preço dela."],
  [/catalogo: comparativo/, "O preço comparativo (\"de\") precisa ser maior que o preço."],
  [/catalogo: variantes_sem_opcao/, "Sem opções, o produto tem uma variante só."],
  [/catalogo: variante_(incompleta|valor)/, "Alguma variante não bate com as opções. Recarregue a página e tente de novo."],
  [/catalogo: variante_repetida/, "Duas variantes com a mesma combinação."],
  [/catalogo: sku_repetido/, "Duas variantes com o mesmo SKU."],
  [/catalogo: sku_de_outro:(.+)/, "Esse SKU já é usado no produto \"$1\"."],
  [/catalogo: sem_colecao/, "Escolha pelo menos uma coleção (a primeira é a principal)."],
  [/catalogo: principal:(.+)/, "\"$1\" tem esta coleção como principal. Troque a coleção principal no produto antes de tirá-lo daqui."],
  [/catalogo: principal_excluir:(\d+)/, "Esta coleção é a principal de $1 produto(s). Troque a coleção principal deles antes de excluir."],
  [/catalogo: foto_tipo/, "Envie uma imagem JPG, PNG, WebP, AVIF ou GIF."],
  [/catalogo: foto_grande/, "Imagem acima de 5 MB. Reduza e tente de novo."],
  [/catalogo: sem_bucket/, "Falta o bucket loja-produtos no Storage (migration 0032)."],
  [/product_collections|column .*(options|product_type|cost_cents|seo_title|archived|barcode).* does not exist|PGRST204|42703/, "O banco ainda não tem a migration 0032 da loja (cadastro de produtos)."],
  [/products_category_slug_fkey|foreign key.*categor/i, "A coleção principal escolhida não existe mais. Recarregue a página."],
];
function catFail(e: unknown): ActionResult<never> {
  const raw = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
  for (const [re, msg] of MAP) {
    const m = re.exec(raw);
    if (m) return { ok: false, error: msg.replace(/\$(\d)/g, (_, i: string) => m[Number(i)] ?? "") };
  }
  return lojaFail(e);
}

export async function saveProductAction(input: unknown): Promise<ActionResult<{ id: string; created: boolean; archivedVariants: number }>> {
  try {
    let a = await actionAuth("loja.catalog.manage");
    const p = ProductSchema.safeParse(input);
    if (!p.success) return { ok: false, error: p.error.issues[0].message };
    const d = p.data;
    // Preço mexido em produto que já existe: confirmação do autenticador.
    if (d.id) {
      const cur = await catalog.getProduct(d.id);
      const prices = (x: { priceCents: number | null }[]) => x.map((v) => v.priceCents ?? -1).join(",");
      if (cur && (cur.priceCents !== d.priceCents || prices(cur.variants.filter((v) => !v.archived)) !== prices(d.variants.filter((v) => v.id)))) a = await assertStepUp();
    }
    const r = await catalog.saveProduct(d);
    await audit(a, r.created ? "loja.product.create" : "loja.product.update", "loja.products", r.id, {
      status: d.status, price_cents: d.priceCents, variants: d.variants.length, options: d.options.map((o) => o.name), collections: d.collections,
      ...(r.archivedVariants ? { archived_variants: r.archivedVariants } : {}),
    });
    done();
    return { ok: true, data: r };
  } catch (e) {
    return catFail(e);
  }
}

export async function duplicateProductAction(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const a = await actionAuth("loja.catalog.manage");
    const r = await catalog.duplicateProduct(String(id));
    await audit(a, "loja.product.duplicate", "loja.products", r.id, { from: id });
    done();
    return { ok: true, data: { id: r.id } };
  } catch (e) {
    return catFail(e);
  }
}

/** Sem venda: exclui. Com venda: arquiva. */
export async function removeProductAction(id: string): Promise<ActionResult<{ result: "deleted" | "archived" }>> {
  try {
    const a = await actionAuth("loja.catalog.manage");
    const result = await catalog.removeProduct(String(id));
    await audit(a, result === "deleted" ? "loja.product.delete" : "loja.product.archive", "loja.products", id, result === "archived" ? { reason: "excluir_com_venda" } : {});
    done();
    return { ok: true, data: { result } };
  } catch (e) {
    return catFail(e);
  }
}

export async function saveCollectionAction(input: unknown): Promise<ActionResult<{ id: string; created: boolean }>> {
  try {
    const a = await actionAuth("loja.catalog.manage");
    const p = CollectionSchema.safeParse(input);
    if (!p.success) return { ok: false, error: p.error.issues[0].message };
    const r = await catalog.saveCollection(p.data);
    await audit(a, r.created ? "loja.collection.create" : "loja.collection.update", "loja.categories", r.id, { products: p.data.productIds.length });
    done();
    return { ok: true, data: r };
  } catch (e) {
    return catFail(e);
  }
}

export async function removeCollectionAction(id: string): Promise<ActionResult> {
  try {
    const a = await actionAuth("loja.catalog.manage");
    await catalog.removeCollection(String(id));
    await audit(a, "loja.collection.delete", "loja.categories", id);
    done();
    return { ok: true };
  } catch (e) {
    return catFail(e);
  }
}
