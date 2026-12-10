"use server";
// Carrinhos abandonados: revelar contato, chamar no WhatsApp e marcar como contatado. Tudo na auditoria.
import { revalidatePath } from "next/cache";
import { actionAuth } from "@/lib/auth";
import type { ActionResult } from "@/lib/errors";
import { brl, fmtCpf, fmtPhone } from "@/lib/loja/types";
import { audit, lojaFail } from "@/lib/loja/kit";
import { getCheckout, markContacted, recoveryUrl } from "@/lib/loja/checkouts";

const ENTITY = "loja.checkouts";

async function load(id: string) {
  const c = await getCheckout(String(id));
  if (!c) throw new Error("nao_encontrado");
  return c;
}

export async function revealCart(id: string): Promise<ActionResult<{ email: string | null; phone: string | null; cpf: string | null }>> {
  try {
    const a = await actionAuth("loja.orders.pii");
    const c = await load(id);
    await audit(a, "loja.pii.reveal", ENTITY, c.id, { kind: "checkout" });
    return { ok: true, data: { email: c.email, phone: c.phone ? fmtPhone(c.phone) : null, cpf: c.cpf ? fmtCpf(c.cpf) : null } };
  } catch (e) {
    return lojaFail(e);
  }
}

/** Monta o link do WhatsApp com a mensagem e o link de recuperação. Mostra o celular, então exige loja.orders.pii. */
export async function whatsappCart(id: string): Promise<ActionResult<{ url: string }>> {
  try {
    const a = await actionAuth("loja.orders.pii");
    const c = await load(id);
    let d = (c.phone ?? "").replace(/\D/g, "");
    if (d.length === 10 || d.length === 11) d = `55${d}`;
    if (d.length < 12 || d.length > 13) throw new Error("sem_telefone");
    const link = recoveryUrl(c.token);
    if (!link) throw new Error("sem_url_loja");
    const first = (c.name ?? "").trim().split(/\s+/)[0];
    const items = c.lines.map((l) => `${l.quantity > 1 ? `${l.quantity}× ` : ""}${l.name}${l.size ? ` ${l.size}` : ""}`).join(", ");
    const text = [
      `Oi${first ? `, ${first}` : ""}! Aqui é da BORA Store.`,
      items ? `Vimos que ficou na sua sacola: ${items} (${brl(c.totalCents || c.subtotalCents)}).` : "Vimos que você começou uma compra e não terminou.",
      `Guardamos tudo para você. É só abrir o link e finalizar: ${link}`,
      "Qualquer dúvida, responde aqui.",
    ].join("\n\n");
    await audit(a, "loja.checkout.whatsapp", ENTITY, c.id, {});
    return { ok: true, data: { url: `https://wa.me/${d}?text=${encodeURIComponent(text)}` } };
  } catch (e) {
    return lojaFail(e);
  }
}

export async function markCartContacted(id: string): Promise<ActionResult> {
  try {
    const a = await actionAuth("loja.orders.read");
    const c = await load(id);
    await markContacted(c.id, a.member.full_name || a.member.email);
    await audit(a, "loja.checkout.contacted", ENTITY, c.id, {});
    revalidatePath("/loja/carrinhos");
    return { ok: true };
  } catch (e) {
    return lojaFail(e);
  }
}
