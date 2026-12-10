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
  created_at: string;
  lat: number | null;
  lng: number | null;
  /** gps = aparelho no momento do cadastro; cep = coordenada do CEP/cidade. */
  source: "gps" | "cep" | null;
};

function asCoord(v: unknown, max: number) {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) && Math.abs(n) <= max ? n : null;
}

function pointOf(props: Record<string, unknown> | null | undefined) {
  const lat = asCoord(props?.lat, 90);
  const lng = asCoord(props?.lng, 180);
  return lat != null && lng != null ? { lat, lng } : null;
}

type EvRow = { lead_id: string | null; session_id: string | null; name: string; props: Record<string, unknown> | null; created_at: string };

async function signupPoints(ids: string[]): Promise<Map<string, { lat: number; lng: number }>> {
  const out = new Map<string, { lat: number; lng: number }>();
  if (!ids.length) return out;
  try {
    const admin = adminClient();
    const { data: byLead, error } = await admin.from("events")
      .select("lead_id,session_id,name,props,created_at")
      .in("lead_id", ids)
      .in("name", ["form_completed", "geo_located"])
      .order("created_at", { ascending: false });
    if (error) return out;
    const rows = (byLead ?? []) as EvRow[];
    const sessions = [...new Set(rows.map((e) => e.session_id).filter((s): s is string => !!s))];
    let extra: EvRow[] = [];
    if (sessions.length) {
      const { data } = await admin.from("events")
        .select("lead_id,session_id,name,props,created_at")
        .eq("name", "geo_located")
        .in("session_id", sessions)
        .order("created_at", { ascending: false });
      extra = (data ?? []) as EvRow[];
    }
    const sessionLead = new Map<string, string>();
    for (const e of rows) if (e.lead_id && e.session_id && !sessionLead.has(e.session_id)) sessionLead.set(e.session_id, e.lead_id);
    for (const e of [...rows, ...extra]) {
      const id = e.lead_id ?? (e.session_id ? sessionLead.get(e.session_id) : null);
      if (!id || out.has(id)) continue;
      const pt = pointOf(e.props);
      if (pt) out.set(id, pt);
    }
  } catch {
    return out;
  }
  return out;
}

export async function cityPeople(slug: string): Promise<ActionResult<{ people: MapPerson[]; total: number }>> {
  try {
    const a = await actionAuth("builder.leads.read");
    const city = slug.trim().slice(0, 80);
    if (!city) return { ok: false, error: "Cidade inválida." };
    const res = await rpc<{ total: number; rows: LeadRow[] }>(a.db, "search_leads", { f: { city_slug: city, limit: 80, sort: "created_at", dir: "desc" } });
    const [rows, { data: cityRow }, gps] = await Promise.all([
      signAvatarRows(res.rows),
      a.db.from("cities").select("lat,lng").eq("slug", city).maybeSingle(),
      signupPoints(res.rows.map((row) => row.id)),
    ]);
    const cepLat = asCoord(cityRow?.lat, 90);
    const cepLng = asCoord(cityRow?.lng, 180);
    return {
      ok: true,
      data: {
        total: res.total,
        people: rows.map((row) => {
          const gpsPt = gps.get(row.id);
          const lat = gpsPt?.lat ?? cepLat;
          const lng = gpsPt?.lng ?? cepLng;
          return {
            id: row.id,
            bora_number: row.bora_number,
            first_name: row.first_name,
            last_name: row.last_name,
            photo_url: row.anonymized_at ? null : row.photo_url ?? null,
            anonymized: !!row.anonymized_at,
            founder: !!row.founder,
            created_at: row.created_at,
            lat: lat ?? null,
            lng: lng ?? null,
            source: gpsPt ? "gps" : lat != null ? "cep" : null,
          };
        }),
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
