"use server";
// Ações do módulo Loja. Cada uma confere a permissão do membro, executa na loja e registra na auditoria do OS.
import { revalidatePath } from "next/cache";
import { actionAuth, assertStepUp } from "@/lib/auth";
import { fail, type ActionResult } from "@/lib/errors";
import type { Perm } from "@/lib/perms";
import * as store from "@/lib/loja/store";
import { safe, searchOrders, fmtCpf, fmtPhone, matchesStatus, METHOD, STATUS, type SafeOrder } from "@/lib/loja/types";
import { inRange, orderDateRange } from "@/lib/loja/filters";

type Auth = Awaited<ReturnType<typeof actionAuth>>;
const actor = (a: Auth): store.Actor => ({ id: a.member.user_id, name: a.member.full_name || a.member.email });

async function audit(a: Auth, action: string, id: string | null, meta: Record<string, unknown> = {}) {
  await a.db.schema("os").rpc("log_event", { p_action: action, p_entity: "loja.orders", p_entity_id: id, p_meta: meta });
}

async function authAny(...perms: Perm[]) {
  const a = await actionAuth();
  if (!perms.some((p) => a.perms.has(p))) throw new Error("sem_permissao");
  return a;
}

function done() {
  revalidatePath("/loja", "layout");
}

const reason = (s: string, min = 3) => {
  const t = (s ?? "").trim();
  if (t.length < min) throw new Error("invalido: nota");
  return t.slice(0, 500);
};

// ---------- Balcão ----------
export async function lookupPickup(q: string): Promise<ActionResult<SafeOrder[]>> {
  try {
    await authAny("loja.pickup", "loja.orders.read");
    const { orders } = await store.snapshot();
    const hits = (q.trim() ? searchOrders(orders, q) : []).slice(0, 20);
    return { ok: true, data: hits.map(safe) };
  } catch (e) {
    return fail(e);
  }
}

export async function confirmPickup(id: string, note?: string): Promise<ActionResult<{ code: string; number: number }>> {
  try {
    const a = await actionAuth("loja.pickup");
    const r = await store.confirmPickup(id, actor(a), note);
    await audit(a, "loja.pickup", r.id, { code: r.code, note: note ?? null });
    done();
    return { ok: true, data: { code: r.code, number: r.number } };
  } catch (e) {
    return fail(e);
  }
}

export async function undoPickup(id: string, note: string): Promise<ActionResult> {
  try {
    const a = await actionAuth("loja.orders.manage");
    await store.undoPickup(id, actor(a), reason(note));
    await audit(a, "loja.pickup.undo", id, { note });
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ---------- Pedido ----------
export async function revealBuyer(id: string): Promise<ActionResult<{ cpf: string; email: string; phone: string; pickupCpf: string | null; pickupPhone: string | null }>> {
  try {
    const a = await actionAuth("loja.orders.pii");
    const o = (await store.snapshot()).orders.find((x) => x.id === id);
    if (!o) throw new Error("nao_encontrado");
    await audit(a, "loja.pii.reveal", id, { code: o.code });
    return { ok: true, data: { cpf: fmtCpf(o.cpf), email: o.email, phone: fmtPhone(o.phone), pickupCpf: o.pickupCpf ? fmtCpf(o.pickupCpf) : null, pickupPhone: o.pickupPhone ? fmtPhone(o.pickupPhone) : null } };
  } catch (e) {
    return fail(e);
  }
}

export async function markPaid(id: string, note: string): Promise<ActionResult> {
  try {
    await actionAuth("loja.orders.manage");
    const a = await assertStepUp();
    await store.payOrder(id, actor(a), reason(note));
    await audit(a, "loja.order.pay_manual", id, { note });
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function cancelOrder(id: string, why: string): Promise<ActionResult> {
  try {
    await actionAuth("loja.orders.manage");
    const a = await assertStepUp();
    await store.cancelOrder(id, actor(a), reason(why));
    await audit(a, "loja.order.cancel", id, { reason: why });
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function refundOrder(id: string, why: string): Promise<ActionResult> {
  try {
    await actionAuth("loja.orders.manage");
    const a = await assertStepUp();
    await store.refundOrder(id, actor(a), reason(why));
    await audit(a, "loja.order.refund", id, { reason: why });
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function addOrderNote(id: string, note: string): Promise<ActionResult> {
  try {
    const a = await authAny("loja.orders.manage", "loja.pickup");
    await store.addNote(id, actor(a), reason(note, 1));
    await audit(a, "loja.order.note", id);
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ---------- Exportação ----------
const cell = (v: unknown) => {
  const t = String(v ?? "");
  return /[";\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};
const dt = (iso: string | null) => (iso ? new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date(iso)) : "");

export async function exportOrders(f: { q?: string; s?: string; m?: string; p?: string; de?: string; ate?: string }): Promise<ActionResult<{ csv: string; rows: number }>> {
  try {
    await actionAuth("loja.export");
    const a = await assertStepUp();
    const { orders } = await store.snapshot();
    const period = orderDateRange({ p: f.p, de: f.de, ate: f.ate });
    const list = searchOrders(orders, f.q).filter((o) => inRange(o.createdAt, period) && matchesStatus(o, f.s) && (!f.m || o.paymentMethod === f.m));
    const head = ["ID", "Número", "Criado em", "Status", "Nome", "CPF", "E-mail", "Telefone", "Itens", "Peças", "Subtotal", "Desconto", "Total", "Cupom", "Pagamento", "Pago em", "ID do pagamento (Pagar.me)", "Quem retira", "CPF de quem retira", "Celular de quem retira", "Retirado em", "Entregue por"];
    const money = (c: number) => (c / 100).toFixed(2).replace(".", ",");
    const rows = list.map((o) => [
      o.code, o.number, dt(o.createdAt), STATUS[o.status].label, o.name, fmtCpf(o.cpf), o.email, fmtPhone(o.phone),
      o.items.map((i) => `${i.quantity}x ${i.name} ${i.size}`).join(" + "), o.items.reduce((n, i) => n + i.quantity, 0),
      money(o.subtotalCents), money(o.discountCents), money(o.totalCents), o.couponCode ?? "", METHOD[o.paymentMethod], dt(o.paidAt), o.paymentId ?? "",
      o.pickupName ?? o.name, fmtCpf(o.pickupCpf ?? o.cpf), fmtPhone(o.pickupPhone ?? o.phone),
      dt(o.pickedUpAt), o.pickedUpBy ?? "",
    ].map(cell).join(";"));
    await audit(a, "loja.export", null, { rows: list.length, filters: f });
    return { ok: true, data: { csv: "﻿" + [head.join(";"), ...rows].join("\n"), rows: list.length } };
  } catch (e) {
    return fail(e);
  }
}

// ---------- Catálogo ----------
export async function saveStock(variantId: string, stock: number): Promise<ActionResult> {
  try {
    const a = await actionAuth("loja.catalog.manage");
    await store.setStock(variantId, stock);
    await a.db.schema("os").rpc("log_event", { p_action: "loja.stock.set", p_entity: "loja.product_variants", p_entity_id: variantId, p_meta: { stock } });
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function savePrice(productId: string, cents: number): Promise<ActionResult> {
  try {
    await actionAuth("loja.catalog.manage");
    const a = await assertStepUp();
    await store.setPrice(productId, cents);
    await a.db.schema("os").rpc("log_event", { p_action: "loja.price.set", p_entity: "loja.products", p_entity_id: productId, p_meta: { cents } });
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function saveProductStatus(productId: string, active: boolean): Promise<ActionResult> {
  try {
    const a = await actionAuth("loja.catalog.manage");
    await store.setProductStatus(productId, active ? "active" : "draft");
    await a.db.schema("os").rpc("log_event", { p_action: "loja.product.status", p_entity: "loja.products", p_entity_id: productId, p_meta: { active } });
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
