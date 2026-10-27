"use server";
import { revalidatePath } from "next/cache";
import { actionAuth } from "@/lib/auth";
import { fail, type ActionResult } from "@/lib/errors";

export async function saveWhatsapp(uf: string, url: string): Promise<ActionResult> {
  try {
    const a = await actionAuth("builder.sites.edit");
    const v = url.trim();
    if (v && !/^https:\/\/(chat\.whatsapp\.com|wa\.me|whatsapp\.com)\//.test(v)) return { ok: false, error: "Use um link https://chat.whatsapp.com/…" };
    const { data: before } = await a.db.from("states").select("whatsapp_url").eq("uf", uf).maybeSingle();
    // Sem permissão, a regra do banco não deixa gravar e não devolve erro: confere se a linha mudou.
    const { data, error } = await a.db.from("states").update({ whatsapp_url: v || null }).eq("uf", uf).select("uf");
    if (error) throw error;
    if (!data?.length) return { ok: false, error: "Não foi possível salvar. Seu acesso não permite trocar os grupos." };
    await a.db.schema("os").rpc("log_event", { p_action: "builder.whatsapp_group", p_entity: "public.states", p_entity_id: uf, p_meta: { from: before?.whatsapp_url ?? null, to: v || null } });
    revalidatePath("/builder/cidades");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
