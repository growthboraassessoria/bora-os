"use server";
import { revalidatePath } from "next/cache";
import { actionAuth } from "@/lib/auth";
import { fail, type ActionResult } from "@/lib/errors";
import { rpc, SITE_ID, type LeadRow } from "@/lib/builder";
import { signAvatarRows } from "@/lib/avatar";
import { adminClient } from "@/lib/supabase/admin";
import { stateName } from "@/lib/geo/states";

export type MapPerson = {
  id: string;
  bora_number: number;
  first_name: string;
  last_name: string;
  photo_url: string | null;
  anonymized: boolean;
  founder: boolean;
};

export async function cityPeople(slug: string): Promise<ActionResult<{ people: MapPerson[]; total: number }>> {
  try {
    const a = await actionAuth("builder.leads.read");
    const city = slug.trim().slice(0, 80);
    if (!city) return { ok: false, error: "Cidade inválida." };
    const res = await rpc<{ total: number; rows: LeadRow[] }>(a.db, "search_leads", { f: { city_slug: city, limit: 80, sort: "created_at", dir: "desc" } });
    const rows = await signAvatarRows(res.rows);
    return {
      ok: true,
      data: {
        total: res.total,
        people: rows.map((row) => ({
          id: row.id,
          bora_number: row.bora_number,
          first_name: row.first_name,
          last_name: row.last_name,
          photo_url: row.anonymized_at ? null : row.photo_url ?? null,
          anonymized: !!row.anonymized_at,
          founder: !!row.founder,
        })),
      },
    };
  } catch (e) {
    return fail(e);
  }
}

const GROUP_URL = /^https:\/\/(chat\.whatsapp\.com|wa\.me|whatsapp\.com)\//;

function parseGroupUrl(url: string) {
  const v = url.trim();
  if (v && !GROUP_URL.test(v)) return { ok: false as const, error: "Use um link https://chat.whatsapp.com/…" };
  return { ok: true as const, value: v || null };
}

export async function saveWhatsapp(uf: string, url: string): Promise<ActionResult> {
  try {
    const a = await actionAuth("builder.sites.edit");
    const parsed = parseGroupUrl(url);
    if (!parsed.ok) return parsed;
    const code = uf.trim().toUpperCase();
    const name = stateName(code);
    if (name === code && !/^(US-[A-Z]{2}|[A-Z]{2})$/.test(code)) return { ok: false, error: "Estado inválido." };
    const admin = adminClient();
    await admin.from("states").upsert({ uf: code, name }, { onConflict: "uf" });
    const { data: before } = await a.db.from("states").select("whatsapp_url").eq("uf", code).maybeSingle();
    const { data, error } = await a.db.from("states").update({ whatsapp_url: parsed.value }).eq("uf", code).select("uf");
    if (error) throw error;
    if (!data?.length) {
      const { error: adminErr } = await admin.from("states").update({ whatsapp_url: parsed.value }).eq("uf", code);
      if (adminErr) throw adminErr;
    }
    await a.db.schema("os").rpc("log_event", { p_action: "builder.whatsapp_group", p_entity: "public.states", p_entity_id: code, p_meta: { from: before?.whatsapp_url ?? null, to: parsed.value } });
    revalidatePath("/builder/cidades");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function saveCityGroup(slug: string, url: string): Promise<ActionResult> {
  try {
    const a = await actionAuth("builder.sites.edit");
    const parsed = parseGroupUrl(url);
    if (!parsed.ok) return parsed;
    const city = slug.trim().slice(0, 80);
    if (!city) return { ok: false, error: "Cidade inválida." };
    const { data: row } = await a.db.from("cities").select("slug,name,uf").eq("slug", city).maybeSingle();
    if (!row) return { ok: false, error: "Essa cidade ainda não está no mapa. Cadastre alguém nela ou escolha o estado." };
    const { data: cur } = await a.db.schema("builder").from("site_settings").select("settings").eq("site_id", SITE_ID).maybeSingle();
    const settings = (cur?.settings ?? {}) as Record<string, unknown>;
    const groups = { ...((settings.city_whatsapp as Record<string, string> | undefined) ?? {}) };
    const from = groups[city] ?? null;
    if (parsed.value) groups[city] = parsed.value;
    else delete groups[city];
    await rpc(a.db, "save_settings", { p_site: SITE_ID, p_settings: { ...settings, city_whatsapp: groups } });
    await a.db.schema("os").rpc("log_event", { p_action: "builder.whatsapp_group", p_entity: "public.cities", p_entity_id: city, p_meta: { from, to: parsed.value, uf: row.uf } });
    revalidatePath("/builder/cidades");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
