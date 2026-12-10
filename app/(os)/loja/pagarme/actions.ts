"use server";
// Regras de pagamento da loja (Pix, cartão, parcelas). Exige loja.catalog.manage e o código do autenticador; fica na auditoria.
import { revalidatePath } from "next/cache";
import { actionAuth, assertStepUp } from "@/lib/auth";
import type { ActionResult } from "@/lib/errors";
import { audit, lojaFail } from "@/lib/loja/kit";
import { setPaymentRules } from "@/lib/loja/settings";
import type { PaymentRules } from "@/lib/loja/payment-rules";

export async function savePaymentRules(input: PaymentRules): Promise<ActionResult<{ rules: PaymentRules }>> {
  try {
    await actionAuth("loja.catalog.manage");
    const a = await assertStepUp();
    const rules = await setPaymentRules(input, a.member.full_name || a.member.email);
    await audit(a, "loja.payment.rules", "loja.settings", null, { ...rules });
    revalidatePath("/loja", "layout");
    return { ok: true, data: { rules } };
  } catch (e) {
    return lojaFail(e);
  }
}
