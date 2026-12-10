// Dados do BORA Triathlon 70.3 Brasília para o módulo Triathlon.
// Produção: schema "tri" do banco (service_role; quem chama já conferiu a permissão do membro).
// Desenvolvimento: com TRI_LOCAL_DIR apontando para projetos/bora-triathlon, lê o .data/tri-local.json da página local.
import "server-only";
import { cache } from "react";
import { promises as fs } from "node:fs";
import path from "node:path";
import { adminClient } from "@/lib/supabase/admin";
import type { TAthlete, TBenefit, TEvent, TNote, TRedemption, TSnapshot, TWorkout } from "./types";

export function triMode(): "supabase" | "local" {
  return process.env.TRI_LOCAL_DIR && process.env.NODE_ENV !== "production" ? "local" : "supabase";
}

export const snapshot = cache(async (): Promise<TSnapshot> => (triMode() === "local" ? localSnapshot() : supabaseSnapshot()));

type Row = Record<string, unknown>;
const s = (v: unknown) => (v == null ? "" : String(v));
const sn = (v: unknown) => (v == null ? null : String(v));
const b = (v: unknown) => v === true || v === "true";

// =============================== Supabase ===============================
async function all(table: string, select = "*", order = "created_at"): Promise<Row[]> {
  const db = adminClient().schema("tri");
  const out: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from(table).select(select).order(order, { ascending: false }).range(from, from + 999);
    if (error) throw error;
    out.push(...((data ?? []) as unknown as Row[]));
    if ((data ?? []).length < 1000) break;
  }
  return out;
}

async function supabaseSnapshot(): Promise<TSnapshot> {
  const [athletes, leads, assessments, contacts, members, workouts, benefits, redemptions, events, notes] = await Promise.all([
    // Nunca traz hash de senha nem de CPF para o OS
    all("athletes", "id,full_name,email,phone,bora_id_match,city,state,created_at,password_set_at"),
    all("leads"),
    all("assessments", "id,lead_id,answers,result,status,completed_at,started_at", "started_at"),
    all("contact_requests"),
    all("members", "*", "updated_at"),
    all("workouts", "id,athlete_id,modality,date,distance_km,duration_min,source,created_at"),
    all("benefits"),
    all("benefit_redemptions"),
    // Eventos: só os últimos 90 dias, nome e data (o painel agrega)
    (async () => {
      const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
      const db = adminClient().schema("tri");
      const out: Row[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await db.from("events").select("name,session_id,lead_id,created_at,props").gte("created_at", since).order("created_at").range(from, from + 999);
        if (error) throw error;
        out.push(...((data ?? []) as Row[]));
        if ((data ?? []).length < 1000) break;
      }
      return out;
    })(),
    all("lead_notes", "id,lead_id,kind,body,author_name,created_at"),
  ]);
  return build({
    athletes: athletes.map((a) => ({ id: s(a.id), name: s(a.full_name), email: s(a.email), phone: s(a.phone), boraIdMatch: s(a.bora_id_match), city: sn(a.city), hasPassword: !!a.password_set_at })),
    leads: leads.map((l) => ({
      id: s(l.id), athleteId: s(l.athlete_id), stage: s(l.stage), commercialStatus: s(l.commercial_status), profile: sn(l.profile),
      registeredWithoutCoach: b(l.registered_without_coach), beginner: b(l.beginner), experienced: b(l.experienced), needsBike: b(l.needs_bike),
      channel: sn(l.channel), viaCoach: b(l.via_coach), coupon: sn(l.coupon), utmSource: sn(l.utm_source), utmCampaign: sn(l.utm_campaign),
      revenue: l.revenue == null ? 0 : Number(l.revenue), createdAt: s(l.created_at),
      ownerId: sn(l.owner_id), ownerName: sn(l.owner_name), nextActionAt: sn(l.next_action_at), nextAction: sn(l.next_action), lostReason: sn(l.lost_reason), lastTouchAt: sn(l.last_touch_at),
    })),
    notes: notes.map((n) => ({ id: s(n.id), leadId: s(n.lead_id), kind: s(n.kind), body: s(n.body), authorName: sn(n.author_name), at: s(n.created_at) })),
    assessments: assessments.map((a) => ({ leadId: s(a.lead_id), answers: (a.answers as Record<string, string>) ?? {}, status: s(a.status), completedAt: sn(a.completed_at) })),
    contacts: contacts.map((c) => ({ leadId: s(c.lead_id), reason: s(c.reason), createdAt: s(c.created_at) })),
    members: members.map((m) => ({ athleteId: s(m.athlete_id), lastLoginAt: sn(m.last_login_at), runyStatus: s(m.runy_status), prepStartAt: sn(m.prep_start_at) })),
    workouts: workouts.map((w) => ({ athleteId: s(w.athlete_id), modality: s(w.modality), date: s(w.date), km: Number(w.distance_km), min: Number(w.duration_min), source: s(w.source) })),
    benefits: benefits.map((x) => ({
      id: s(x.id), title: s(x.title), partner: s(x.partner), category: s(x.category), offerLabel: s(x.offer_label), eligibility: s(x.eligibility),
      active: b(x.active), stock: x.stock == null ? null : Number(x.stock), example: false,
    })),
    redemptions: redemptions.map((r) => ({ id: s(r.id), benefitId: s(r.benefit_id), athleteId: s(r.athlete_id), status: s(r.status), createdAt: s(r.created_at) })),
    events: events.map((e) => ({ name: s(e.name), sessionId: sn(e.session_id), leadId: sn(e.lead_id), createdAt: s(e.created_at), props: (e.props as Record<string, unknown>) ?? {} })),
    mode: "supabase",
  });
}

// =============================== Local ===============================
async function localSnapshot(): Promise<TSnapshot> {
  const file = path.join(process.env.TRI_LOCAL_DIR!, ".data", "tri-local.json");
  let db: Record<string, Row[]> = {};
  try {
    db = JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    /* página local ainda sem dados */
  }
  const L = (k: string) => (db[k] ?? []) as Row[];
  return build({
    athletes: L("athletes").map((a) => ({ id: s(a.id), name: s(a.fullName), email: s(a.email), phone: s(a.phone), boraIdMatch: "none", city: null, hasPassword: !!a.passwordHash })),
    leads: L("leads").map((l) => {
      const assess = L("assessments").find((a) => a.leadId === l.id && a.status === "completed");
      const res = (assess?.result ?? null) as { profile?: string; flags?: Record<string, boolean> } | null;
      const attr = (l.attribution ?? {}) as Record<string, unknown>;
      return {
        id: s(l.id), athleteId: s(l.athleteId), stage: s(l.stage), commercialStatus: s(l.commercialStatus) || "new", profile: res?.profile ?? null,
        registeredWithoutCoach: !!res?.flags?.registeredWithoutCoach, beginner: !!res?.flags?.beginner, experienced: !!res?.flags?.experienced,
        needsBike: !!res?.flags?.needsBike, channel: sn(attr.channel), viaCoach: b(attr.viaCoach), coupon: sn(l.coupon),
        utmSource: sn(attr.utmSource), utmCampaign: sn(attr.utmCampaign), revenue: 0, createdAt: s(l.createdAt),
        ownerId: sn(l.ownerId), ownerName: sn(l.ownerName), nextActionAt: sn(l.nextActionAt), nextAction: sn(l.nextAction), lostReason: sn(l.lostReason), lastTouchAt: sn(l.lastTouchAt),
      };
    }),
    notes: L("leadNotes").map((n) => ({ id: s(n.id), leadId: s(n.leadId), kind: s(n.kind), body: s(n.body), authorName: sn(n.authorName), at: s(n.createdAt) })),
    assessments: L("assessments").map((a) => ({ leadId: s(a.leadId), answers: (a.answers as Record<string, string>) ?? {}, status: s(a.status), completedAt: sn(a.completedAt) })),
    contacts: L("contacts").map((c) => ({ leadId: s(c.leadId), reason: s(c.reason), createdAt: s(c.createdAt) })),
    members: L("members").map((m) => ({ athleteId: s(m.athleteId), lastLoginAt: sn(m.lastLoginAt), runyStatus: s(m.runyStatus), prepStartAt: sn(m.prepStartAt) })),
    workouts: L("workouts").map((w) => ({ athleteId: s(w.athleteId), modality: s(w.modality), date: s(w.date), km: Number(w.distanceKm), min: Number(w.durationMin), source: s(w.source) })),
    benefits: L("benefits").map((x) => ({
      id: s(x.id), title: s(x.title), partner: s(x.partner), category: s(x.category), offerLabel: s(x.offerLabel), eligibility: s(x.eligibility),
      active: b(x.active), stock: x.stock == null ? null : Number(x.stock), example: b(x.example),
    })),
    redemptions: L("redemptions").map((r) => ({ id: s(r.id), benefitId: s(r.benefitId), athleteId: s(r.athleteId), status: s(r.status), createdAt: s(r.createdAt) })),
    events: L("events").map((e) => ({ name: s(e.name), sessionId: sn(e.sessionId), leadId: sn(e.leadId), createdAt: s(e.timestamp), props: (e.props as Record<string, unknown>) ?? {} })),
    mode: "local",
  });
}

// =============================== Montagem ===============================
type Raw = {
  athletes: { id: string; name: string; email: string; phone: string; boraIdMatch: string; city: string | null; hasPassword: boolean }[];
  leads: {
    id: string; athleteId: string; stage: string; commercialStatus: string; profile: string | null; registeredWithoutCoach: boolean;
    beginner: boolean; experienced: boolean; needsBike: boolean; channel: string | null; viaCoach: boolean; coupon: string | null;
    utmSource: string | null; utmCampaign: string | null; revenue: number; createdAt: string;
    ownerId: string | null; ownerName: string | null; nextActionAt: string | null; nextAction: string | null; lostReason: string | null; lastTouchAt: string | null;
  }[];
  notes: TNote[];
  assessments: { leadId: string; answers: Record<string, string>; status: string; completedAt: string | null }[];
  contacts: { leadId: string; reason: string; createdAt: string }[];
  members: { athleteId: string; lastLoginAt: string | null; runyStatus: string; prepStartAt: string | null }[];
  workouts: TWorkout[];
  benefits: Omit<TBenefit, "redeemed" | "remaining">[];
  redemptions: TRedemption[];
  events: TEvent[];
  mode: "supabase" | "local";
};

function build(r: Raw): TSnapshot {
  const byAthlete = new Map(r.athletes.map((a) => [a.id, a]));
  const notesBy = new Map<string, TNote[]>();
  for (const n of [...r.notes].sort((x, y) => y.at.localeCompare(x.at))) notesBy.set(n.leadId, [...(notesBy.get(n.leadId) ?? []), n]);
  const athletes: TAthlete[] = r.leads.map((l) => {
    const a = byAthlete.get(l.athleteId);
    const assess = r.assessments.filter((x) => x.leadId === l.id).sort((x, y) => (y.completedAt ?? "").localeCompare(x.completedAt ?? ""))[0];
    const contact = r.contacts.filter((c) => c.leadId === l.id).sort((x, y) => x.createdAt.localeCompare(y.createdAt))[0];
    const m = r.members.find((x) => x.athleteId === l.athleteId);
    const w = r.workouts.filter((x) => x.athleteId === l.athleteId);
    return {
      leadId: l.id, athleteId: l.athleteId, name: a?.name ?? "", email: a?.email ?? "", phone: a?.phone ?? "", boraIdMatch: a?.boraIdMatch ?? "none",
      stage: l.stage, commercialStatus: l.commercialStatus, profile: l.profile, registeredWithoutCoach: l.registeredWithoutCoach, beginner: l.beginner,
      experienced: l.experienced, needsBike: l.needsBike, channel: l.channel ?? "direto", viaCoach: l.viaCoach, coupon: l.coupon,
      utmSource: l.utmSource, utmCampaign: l.utmCampaign, revenue: l.revenue, createdAt: l.createdAt,
      answers: assess?.answers ?? {}, completedAt: assess?.status === "completed" ? assess.completedAt : null,
      contactRequestedAt: contact?.createdAt ?? null, contactReason: contact?.reason ?? null,
      lastLoginAt: m?.lastLoginAt ?? null, workouts: w.length, km: w.reduce((t, x) => t + x.km, 0),
      city: a?.city ?? assess?.answers.city ?? null, ownerId: l.ownerId, ownerName: l.ownerName, nextActionAt: l.nextActionAt, nextAction: l.nextAction,
      lostReason: l.lostReason, lastTouchAt: l.lastTouchAt, hasPassword: a?.hasPassword ?? false,
      notesCount: (notesBy.get(l.id) ?? []).filter((n) => n.kind !== "sistema").length,
      lastNote: (() => {
        const n = (notesBy.get(l.id) ?? []).find((x) => x.kind !== "sistema");
        return n ? { kind: n.kind, body: n.body, at: n.at, by: n.authorName } : null;
      })(),
    };
  });
  const benefits: TBenefit[] = r.benefits.map((x) => {
    const redeemed = r.redemptions.filter((y) => y.benefitId === x.id && y.status !== "cancelado").length;
    return { ...x, redeemed, remaining: x.stock == null ? null : Math.max(0, x.stock - redeemed) };
  });
  return { mode: r.mode, athletes, benefits, redemptions: r.redemptions, workouts: r.workouts, events: r.events, members: r.members.length };
}
