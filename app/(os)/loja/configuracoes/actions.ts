"use server";
// Loja aberta/fechada com senha. Tudo exige loja.catalog.manage e o código do autenticador; a senha nunca vai para a auditoria.
import { revalidatePath } from "next/cache";
import { actionAuth, assertStepUp } from "@/lib/auth";
import type { ActionResult } from "@/lib/errors";
import { audit, lojaFail } from "@/lib/loja/kit";
import * as settings from "@/lib/loja/settings";

const ENTITY = "loja.settings";
type A = Awaited<ReturnType<typeof assertStepUp>>;
const who = (a: A) => a.member.full_name || a.member.email;
const done = () => revalidatePath("/loja", "layout");

async function guard() {
  await actionAuth("loja.catalog.manage");
  return assertStepUp();
}

export async function setStoreStatus(status: "open" | "password"): Promise<ActionResult> {
  try {
    const a = await guard();
    const s = status === "password" ? "password" : "open";
    await settings.setStatus(s, who(a));
    await audit(a, s === "password" ? "loja.store.close" : "loja.store.open", ENTITY, null, { status: s });
    done();
    return { ok: true };
  } catch (e) {
    return lojaFail(e);
  }
}

export async function setStorePassword(password: string, closeNow: boolean): Promise<ActionResult<{ version: number }>> {
  try {
    const a = await guard();
    const version = await settings.setPassword(String(password ?? ""), who(a));
    await audit(a, "loja.store.password", ENTITY, null, { version });
    if (closeNow) {
      await settings.setStatus("password", who(a));
      await audit(a, "loja.store.close", ENTITY, null, { status: "password" });
    }
    done();
    return { ok: true, data: { version } };
  } catch (e) {
    return lojaFail(e);
  }
}

export async function setStoreMessage(message: string): Promise<ActionResult> {
  try {
    const a = await guard();
    await settings.setMessage(String(message ?? ""), who(a));
    await audit(a, "loja.store.message", ENTITY, null, { length: String(message ?? "").trim().length });
    done();
    return { ok: true };
  } catch (e) {
    return lojaFail(e);
  }
}
