"use server";
import { actionAuth } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { fail, type ActionResult } from "@/lib/errors";
import { doorUnit, doorUnitsFor, metersBetween } from "@/lib/units";
import { parseCardScan, phoneTail, searchToken, type DoorHit, type DoorMember, type DoorVisit } from "@/lib/operador";
import { signAvatarRows } from "@/lib/avatar";

function gate(perms: Set<string>) {
  if (!perms.has("operador.checkin") && !perms.has("builder.leads.read")) throw new Error("sem_permissao");
}

function rowHit(r: Record<string, unknown>): DoorHit {
  return {
    id: String(r.id),
    bora_number: Number(r.bora_number),
    first_name: String(r.first_name ?? ""),
    last_name: String(r.last_name ?? ""),
    city: String(r.city ?? ""),
    state: String(r.state ?? ""),
    photo_url: (r.photo_url as string | null) ?? null,
    referral_code: String(r.referral_code ?? ""),
    founder: false,
    anonymized: r.anonymized_at != null,
  };
}

function visitFromEvent(e: { created_at: string; props: Record<string, unknown> | null }): DoorVisit {
  const p = e.props ?? {};
  return {
    at: e.created_at,
    city: String(p.unit_city ?? "").trim() || "BORA",
    uf: String(p.unit_uf ?? ""),
    spot: String(p.unit_spot ?? "") || null,
    via: p.via === "gps" ? "gps" : "unit",
  };
}

const SELECT = "id,bora_number,first_name,last_name,city,state,photo_url,referral_code,anonymized_at";
const PAGE = 30;

/** Busca da recepção. Sem termo, lista todos os cadastros (ou os do estado), em ordem alfabética e em páginas de 30. */
export async function searchDoor(q: string, uf?: string, offset = 0): Promise<ActionResult<{ hits: DoorHit[]; total: number; more: boolean }>> {
  try {
    const a = await actionAuth();
    gate(a.perms);
    const term = parseCardScan(q);
    const state = (uf ?? "").trim().toUpperCase();
    const db = adminClient();
    const digits = term.replace(/\D/g, "");
    const token = searchToken(term);
    const parts = token.split(/\s+/).filter(Boolean);
    let query = db.from("leads").select(SELECT, { count: "exact" }).order("first_name").order("last_name").order("bora_number").range(offset, offset + PAGE - 1);
    if (state) query = query.eq("state", state);

    if (digits.length === 11) {
      query = query.or(`cpf.eq.${digits},phone.eq.${digits},phone.like.%${digits}%`);
    } else if (digits.length >= 8 && digits.length <= 10) {
      query = query.or(`phone.like.%${digits}%,cpf.eq.${digits}`);
    } else if (/^\d{1,7}$/.test(digits) && (!token || token === digits)) {
      query = query.or(`bora_number.eq.${Number(digits)},referral_code.ilike.${digits}%`);
    } else if (parts.length >= 2) {
      query = query.ilike("first_name", `%${parts[0]}%`).ilike("last_name", `%${parts[1]}%`);
    } else if (parts[0]) {
      const t = parts[0];
      query = query.or(`referral_code.eq.${t.toUpperCase()},referral_code.ilike.${t}%,first_name.ilike.%${t}%,last_name.ilike.%${t}%,city.ilike.%${t}%`);
    }

    const { data, error, count } = await query;
    if (error) throw error;
    const rows = await signAvatarRows(data ?? []);
    const ids = rows.map((r) => r.id);
    const founders = new Set<string>();
    if (ids.length) {
      const { data: fs } = await db.from("founder_status").select("lead_id").in("lead_id", ids).eq("status", "active");
      for (const x of fs ?? []) founders.add(x.lead_id);
    }
    const total = count ?? offset + rows.length;
    return { ok: true, data: { hits: rows.map((r) => ({ ...rowHit(r), founder: founders.has(r.id) })), total, more: offset + rows.length < total } };
  } catch (e) {
    return fail(e);
  }
}

export async function getDoorMember(id: string): Promise<ActionResult<DoorMember>> {
  try {
    const a = await actionAuth();
    gate(a.perms);
    const db = adminClient();
    const { data: r, error } = await db.from("leads").select(`${SELECT},created_at,phone`).eq("id", id).maybeSingle();
    if (error) throw error;
    if (!r) return { ok: false, error: "Não encontrado." };
    const member = (await signAvatarRows([r]))[0] ?? r;
    const [{ data: fs }, { data: evs }] = await Promise.all([
      db.from("founder_status").select("lead_id").eq("lead_id", id).eq("status", "active").maybeSingle(),
      db.from("events").select("created_at,props").eq("lead_id", id).eq("name", "unit_checkin").order("created_at", { ascending: false }).limit(20),
    ]);
    const checkins = (evs ?? []).map((e) => visitFromEvent(e as { created_at: string; props: Record<string, unknown> | null }));
    return {
      ok: true,
      data: {
        ...rowHit(member),
        founder: !!fs,
        created_at: r.created_at,
        phone_tail: r.anonymized_at ? null : phoneTail(r.phone),
        last_checkin: checkins[0]?.at ?? null,
        checkins,
      },
    };
  } catch (e) {
    return fail(e);
  }
}

export async function confirmEntry(id: string, unitId: string, geo?: { lat: number; lng: number } | null): Promise<ActionResult<{ at: string; visit: DoorVisit }>> {
  try {
    const a = await actionAuth();
    gate(a.perms);
    const unit = doorUnit(unitId);
    if (!unit) return { ok: false, error: "Escolha a Unidade BORA em que você está." };
    const allowed = doorUnitsFor(a.ufs);
    if (!allowed.some((u) => u.id === unit.id)) return { ok: false, error: "Essa unidade está fora do seu escopo." };
    const db = adminClient();
    const { data: lead, error: le } = await db.from("leads").select("id,anonymized_at").eq("id", id).maybeSingle();
    if (le) throw le;
    if (!lead) return { ok: false, error: "Não encontrado." };
    if (lead.anonymized_at) return { ok: false, error: "Cadastro anonimizado." };
    const dist = geo ? Math.round(metersBetween(geo.lat, geo.lng, unit.lat, unit.lng)) : null;
    const via: "gps" | "unit" = dist != null && dist <= unit.radius_m ? "gps" : "unit";
    const at = new Date().toISOString();
    const visit: DoorVisit = { at, city: unit.city, uf: unit.uf, spot: unit.spot ?? null, via };
    const { error } = await db.from("events").insert({
      name: "unit_checkin",
      lead_id: id,
      path: "/operador",
      props: {
        operator_id: a.member.user_id,
        operator: a.member.full_name,
        unit_id: unit.id,
        unit_slug: unit.slug,
        unit_city: unit.city,
        unit_uf: unit.uf,
        unit_spot: unit.spot ?? null,
        via,
        distance_m: dist,
      },
      created_at: at,
    });
    if (error) throw error;
    await a.db.schema("os").rpc("log_event", {
      p_action: "operador.checkin",
      p_entity: "public.leads",
      p_entity_id: id,
      p_meta: { at, unit_id: unit.id, unit: `Unidade BORA ${unit.spot || unit.city}`, via, distance_m: dist },
    });
    return { ok: true, data: { at, visit } };
  } catch (e) {
    return fail(e);
  }
}
