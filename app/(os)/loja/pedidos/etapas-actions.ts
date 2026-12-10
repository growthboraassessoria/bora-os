"use server";
// Ações das etapas do pedido (linha de processo): avançar, voltar uma etapa e avançar vários de uma vez.
// Mesmo padrão de ../actions.ts: confere loja.orders.manage, executa na loja e registra na auditoria do OS.
import { revalidatePath } from "next/cache";
import { actionAuth } from "@/lib/auth";
import type { ActionResult } from "@/lib/errors";
import * as store from "@/lib/loja/store";
import { actorOf, audit, lojaFail } from "@/lib/loja/kit";
import type { StageAction } from "@/lib/loja/etapas";

const FORWARD: StageAction[] = ["processing", "packed", "shipped", "delivered"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAP: [RegExp, string][] = [
  [/etapa_sem_pagamento/, "Só avança pedido com pagamento aprovado."],
  [/etapa_bloqueada/, "Pedido cancelado ou estornado não anda na linha."],
  [/etapa_ja_feita/, "Esse pedido já passou dessa etapa."],
  [/etapa_use_balcao/, "A retirada no evento se confirma no balcão (Confirmar retirada)."],
  [/etapa_inicial/, "Não há etapa para desfazer."],
  [/invalido: nota/, "Escreva o motivo (pelo menos 3 letras)."],
  [/invalido: etapa/, "Etapa inválida."],
  [/set_order_stage|processing_at|packed_at|shipped_at|PGRST202|order_events_kind_check/, "O banco ainda não tem a migration 0031 da loja (etapas do pedido)."],
];
function stageFail(e: unknown): ActionResult<never> {
  const raw = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
  for (const [re, msg] of MAP) if (re.test(raw)) return { ok: false, error: msg };
  return lojaFail(e);
}
const msgOf = (e: unknown) => (stageFail(e) as { error: string }).error;

const cleanNote = (n?: string | null) => (n ?? "").trim().slice(0, 500) || null;

/** Avança um pedido para a etapa pedida (pode pular etapas; a linha mostra "pulou"). */
export async function advanceOrder(id: string, stage: StageAction, note?: string): Promise<ActionResult<{ stage: string }>> {
  try {
    if (!FORWARD.includes(stage) || !UUID.test(id)) throw new Error("invalido: etapa");
    const a = await actionAuth("loja.orders.manage");
    const n = cleanNote(note);
    const r = await store.setOrderStage(id, stage, actorOf(a), n);
    await audit(a, "loja.order.stage", "loja.orders", id, { stage, note: n });
    revalidatePath("/loja", "layout");
    return { ok: true, data: { stage: r } };
  } catch (e) {
    return stageFail(e);
  }
}

/** Volta a última etapa (nota obrigatória). */
export async function undoStage(id: string, note: string): Promise<ActionResult<{ stage: string }>> {
  try {
    if (!UUID.test(id)) throw new Error("nao_encontrado");
    const n = cleanNote(note);
    if (!n || n.length < 3) throw new Error("invalido: nota");
    const a = await actionAuth("loja.orders.manage");
    const r = await store.setOrderStage(id, "back", actorOf(a), n);
    await audit(a, "loja.order.stage.undo", "loja.orders", id, { note: n, stage: r });
    revalidatePath("/loja", "layout");
    return { ok: true, data: { stage: r } };
  } catch (e) {
    return stageFail(e);
  }
}

export type BulkResult = { done: number; skipped: { code: string; error: string }[] };

/** Avança vários pedidos de uma vez (ex.: 20 separados). Cada um segue as mesmas regras; os que não podem ficam de fora. */
export async function advanceOrders(ids: string[], stage: StageAction): Promise<ActionResult<BulkResult>> {
  try {
    if (!["processing", "packed", "shipped"].includes(stage)) throw new Error("invalido: etapa");
    const list = [...new Set((Array.isArray(ids) ? ids : []).filter((x) => typeof x === "string" && UUID.test(x)))].slice(0, 300);
    if (!list.length) throw new Error("invalido: etapa");
    const a = await actionAuth("loja.orders.manage");
    const actor = actorOf(a);
    const codes = new Map((await store.snapshot()).orders.map((o) => [o.id, o.code]));
    const out: BulkResult = { done: 0, skipped: [] };
    for (const id of list) {
      try {
        await store.setOrderStage(id, stage, actor, "Em massa");
        out.done++;
      } catch (e) {
        out.skipped.push({ code: codes.get(id) ?? id.slice(0, 8), error: msgOf(e) });
      }
    }
    await audit(a, "loja.order.stage.bulk", "loja.orders", null, { stage, done: out.done, skipped: out.skipped.length, ids: list });
    revalidatePath("/loja", "layout");
    return { ok: true, data: out };
  } catch (e) {
    return stageFail(e);
  }
}
