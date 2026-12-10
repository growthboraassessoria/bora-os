"use server";
// Descontos: criar, salvar, ativar/desativar e excluir. Exige loja.catalog.manage e vai para a auditoria.
import { revalidatePath } from "next/cache";
import { actionAuth } from "@/lib/auth";
import type { ActionResult } from "@/lib/errors";
import * as store from "@/lib/loja/store";
import { DiscountSchema, randomCode, toCoupon } from "@/lib/loja/discounts";
import { audit, lojaFail } from "@/lib/loja/kit";

const ENTITY = "loja.coupons";
const done = () => revalidatePath("/loja", "layout");

export async function saveDiscount(input: unknown): Promise<ActionResult<{ code: string; created: boolean }>> {
  try {
    const a = await actionAuth("loja.catalog.manage");
    const p = DiscountSchema.safeParse(input);
    if (!p.success) return { ok: false, error: p.error.issues[0].message };
    const d = p.data;
    const original = d.original?.trim().toUpperCase() || null;
    // Automático: o código é interno. Mantém o atual ao editar; gera um novo ao criar.
    const code = d.method === "code" ? d.code : original && original.startsWith("AUTO") ? original : randomCode(8, "AUTO");
    const snap = await store.snapshot();
    if (d.kind !== "free_shipping" && d.appliesTo === "products" && d.productIds.some((id) => !snap.products.some((x) => x.id === id))) throw new Error("desconto_produto");
    if (d.kind !== "free_shipping" && d.appliesTo === "categories" && d.categorySlugs.some((s) => !snap.categories.some((x) => x.slug === s))) throw new Error("desconto_categoria");
    const c = toCoupon(d, code);
    await store.saveCoupon(c, original);
    await audit(a, original ? "loja.coupon.update" : "loja.coupon.create", ENTITY, code, {
      ...(original && original !== code ? { from: original } : {}),
      method: c.method, kind: c.kind, value: c.value, applies_to: c.appliesTo, active: c.active,
    });
    done();
    return { ok: true, data: { code, created: !original } };
  } catch (e) {
    return lojaFail(e);
  }
}

export async function setDiscountActive(code: string, active: boolean): Promise<ActionResult> {
  try {
    const a = await actionAuth("loja.catalog.manage");
    await store.setCouponActive(String(code), !!active);
    await audit(a, "loja.coupon.toggle", ENTITY, code, { active: !!active });
    done();
    return { ok: true };
  } catch (e) {
    return lojaFail(e);
  }
}

/** Sem uso: exclui. Com uso: só desativa (os pedidos continuam apontando para o código). */
export async function removeDiscount(code: string): Promise<ActionResult<{ result: "deleted" | "deactivated" }>> {
  try {
    const a = await actionAuth("loja.catalog.manage");
    const result = await store.deleteCoupon(String(code));
    await audit(a, result === "deleted" ? "loja.coupon.delete" : "loja.coupon.toggle", ENTITY, code, result === "deleted" ? {} : { active: false, reason: "excluir_com_uso" });
    done();
    return { ok: true, data: { result } };
  } catch (e) {
    return lojaFail(e);
  }
}
