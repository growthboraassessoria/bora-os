// Escrita e ficha completa do BORA Triathlon para o módulo Triathlon do OS (cadastro pela equipe, estágio,
// início da preparação, benefícios e resgates). Quem chama já conferiu a permissão do membro.
// Produção: schema "tri" do banco (service_role). Desenvolvimento: o .data/tri-local.json da página local (TRI_LOCAL_DIR).
import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { adminClient } from "@/lib/supabase/admin";
import { triMode } from "./store";

export const CAMPAIGN_ID = "tri-brasilia-2027";
export const CONSENT_VERSION_OS = "os-cadastro-2026-11-27";
export const STAGE_IDS = ["lead_registered", "assessment_completed", "evaluation_requested", "proposal_received", "checkout_started", "payment_confirmed", "active_student"] as const;
export const COMMERCIAL_IDS = ["new", "in_contact", "proposal_sent", "won", "lost", "not_now"] as const;
export const BENEFIT_CATEGORIES = ["vestuario", "equipamentos", "bike", "lojas", "saude", "nutricao", "provas", "outros"] as const;

type Row = Record<string, unknown>;
const now = () => new Date().toISOString();
const db = () => adminClient().schema("tri");
const local = () => triMode() === "local";

// ── Arquivo local (mesmo formato da página) ─────────────────────────────────
const g = globalThis as typeof globalThis & { __triOsQueue?: Promise<unknown> };
function localFile() {
  return path.join(process.env.TRI_LOCAL_DIR!, ".data", "tri-local.json");
}
async function withLocal<T>(fn: (d: Record<string, Row[]>) => T, write = true): Promise<T> {
  const run = (g.__triOsQueue ?? Promise.resolve()).then(async () => {
    let d: Record<string, Row[]> = {};
    try {
      d = JSON.parse(await fs.readFile(localFile(), "utf8"));
    } catch {
      /* sem dados ainda */
    }
    for (const k of ["athletes", "leads", "assessments", "contacts", "coupons", "events", "members", "workouts", "benefits", "redemptions", "leadNotes"]) d[k] ??= [];
    const out = fn(d);
    if (write) await fs.writeFile(localFile(), JSON.stringify(d, null, 2));
    return out;
  });
  g.__triOsQueue = run.catch(() => undefined);
  return run;
}

// ── Cadastro pela equipe ─────────────────────────────────────────────────────
export type NewAthlete = { fullName: string; email: string; phone: string; city: string | null; state: string | null; stage: string; coupon: string | null; marketing: boolean };

export async function createAthlete(a: NewAthlete, by: string): Promise<{ leadId: string; athleteId: string }> {
  const email = a.email.trim().toLowerCase();
  if (local()) {
    return withLocal((d) => {
      if (d.athletes.some((x) => String(x.email).toLowerCase() === email)) throw new Error("ja_cadastrado");
      const athleteId = randomUUID();
      const leadId = randomUUID();
      const at = now();
      d.athletes.push({ id: athleteId, boraId: null, fullName: a.fullName, email, phone: a.phone, createdAt: at });
      d.leads.push({
        id: leadId, athleteId, campaignId: CAMPAIGN_ID, stage: a.stage, commercialStatus: "new", boraIdMatch: "none",
        attribution: { channel: "equipe", source: "bora-os", registeredBy: by }, coupon: a.coupon,
        consents: { privacyNotice: true, serviceContact: true, marketing: a.marketing, version: CONSENT_VERSION_OS, at, source: "bora-os" },
        createdAt: at, idempotencyKeys: [],
      });
      d.members.push({ athleteId, city: a.city, state: a.state, instagram: null, prepStartAt: null, runyStatus: "not_connected", runyRef: null, runyLastSyncAt: null, lastLoginAt: null });
      return { leadId, athleteId };
    });
  }
  const { data: dup } = await db().from("athletes").select("id").ilike("email", email).limit(1);
  if (dup?.length) throw new Error("ja_cadastrado");
  const { data: ath, error: e1 } = await db().from("athletes").insert({ full_name: a.fullName, email, phone: a.phone, city: a.city, state: a.state }).select("id").single();
  if (e1) throw e1;
  const { data: lead, error: e2 } = await db()
    .from("leads")
    .insert({ athlete_id: ath.id, campaign_id: CAMPAIGN_ID, stage: a.stage, coupon: a.coupon, channel: "equipe", landing_page: "bora-os", referrer: `bora-os:${by}`.slice(0, 120) })
    .select("id")
    .single();
  if (e2) throw e2;
  const consents = [
    { lead_id: lead.id, purpose: "privacy_notice", granted: true, version: CONSENT_VERSION_OS, source: "bora-os" },
    { lead_id: lead.id, purpose: "service_contact", granted: true, version: CONSENT_VERSION_OS, source: "bora-os" },
    { lead_id: lead.id, purpose: "marketing", granted: a.marketing, version: CONSENT_VERSION_OS, source: "bora-os" },
  ];
  const { error: e3 } = await db().from("consents").insert(consents);
  if (e3) throw e3;
  const { error: e4 } = await db().from("members").upsert({ athlete_id: ath.id, city: a.city, state: a.state });
  if (e4) throw e4;
  return { leadId: String(lead.id), athleteId: String(ath.id) };
}

// ── Estágio, situação comercial e início da preparação ───────────────────────
export async function updateLead(leadId: string, patch: { stage?: string; commercialStatus?: string }) {
  if (local()) {
    return withLocal((d) => {
      const l = d.leads.find((x) => x.id === leadId);
      if (!l) throw new Error("nao_encontrado");
      if (patch.stage) l.stage = patch.stage;
      if (patch.commercialStatus) l.commercialStatus = patch.commercialStatus;
    });
  }
  const row: Row = { updated_at: now() };
  if (patch.stage) row.stage = patch.stage;
  if (patch.commercialStatus) row.commercial_status = patch.commercialStatus;
  const { error } = await db().from("leads").update(row).eq("id", leadId);
  if (error) throw error;
}

// ── Gestão de candidatos ────────────────────────────────────────────────────
export const NOTE_KIND_IDS = ["nota", "whatsapp", "ligacao", "email", "reuniao", "sistema"] as const;
export type CrmPatch = { ownerId?: string | null; ownerName?: string | null; nextActionAt?: string | null; nextAction?: string | null; lostReason?: string | null };

export async function updateCrm(leadId: string, p: CrmPatch) {
  if (local()) {
    return withLocal((d) => {
      const l = d.leads.find((x) => x.id === leadId);
      if (!l) throw new Error("nao_encontrado");
      if ("ownerId" in p) l.ownerId = p.ownerId ?? null;
      if ("ownerName" in p) l.ownerName = p.ownerName ?? null;
      if ("nextActionAt" in p) l.nextActionAt = p.nextActionAt ?? null;
      if ("nextAction" in p) l.nextAction = p.nextAction ?? null;
      if ("lostReason" in p) l.lostReason = p.lostReason ?? null;
    });
  }
  const row: Row = { updated_at: now() };
  if ("ownerId" in p) row.owner_id = p.ownerId ?? null;
  if ("ownerName" in p) row.owner_name = p.ownerName ?? null;
  if ("nextActionAt" in p) row.next_action_at = p.nextActionAt ?? null;
  if ("nextAction" in p) row.next_action = p.nextAction ?? null;
  if ("lostReason" in p) row.lost_reason = p.lostReason ?? null;
  const { error } = await db().from("leads").update(row).eq("id", leadId);
  if (error) throw error;
}

/** Registra no histórico. Contato de verdade (WhatsApp, ligação, e-mail, reunião) atualiza o "último contato". */
export async function addNote(leadId: string, kind: (typeof NOTE_KIND_IDS)[number], body: string, author: { id: string | null; name: string }) {
  const touch = kind !== "nota" && kind !== "sistema";
  if (local()) {
    return withLocal((d) => {
      const l = d.leads.find((x) => x.id === leadId);
      if (!l) throw new Error("nao_encontrado");
      d.leadNotes.push({ id: randomUUID(), leadId, kind, body, authorId: author.id, authorName: author.name, createdAt: now() });
      if (touch) l.lastTouchAt = now();
    });
  }
  const { error } = await db().from("lead_notes").insert({ lead_id: leadId, kind, body, author_id: author.id, author_name: author.name });
  if (error) throw error;
  if (touch) {
    const r = await db().from("leads").update({ last_touch_at: now() }).eq("id", leadId);
    if (r.error) throw r.error;
  }
}

/** Equipe ativa do OS, para escolher o responsável. */
export async function listTeam(): Promise<{ id: string; name: string }[]> {
  if (local()) return [];
  const { data, error } = await adminClient().schema("os").from("members").select("user_id,full_name,email,status").eq("status", "active").order("full_name");
  if (error) throw error;
  return ((data ?? []) as Row[]).map((m) => ({ id: String(m.user_id), name: String(m.full_name || m.email) }));
}

export async function setPrepStart(athleteId: string, date: string | null) {
  if (local()) {
    return withLocal((d) => {
      let m = d.members.find((x) => x.athleteId === athleteId);
      if (!m) {
        m = { athleteId, city: null, state: null, instagram: null, prepStartAt: null, runyStatus: "not_connected", runyRef: null, runyLastSyncAt: null, lastLoginAt: null };
        d.members.push(m);
      }
      m.prepStartAt = date;
    });
  }
  const { error } = await db().from("members").upsert({ athlete_id: athleteId, prep_start_at: date, updated_at: now() });
  if (error) throw error;
}

// ── Benefícios e resgates ────────────────────────────────────────────────────
export type BenefitInput = {
  title: string; partner: string; category: string; description: string; howToUse: string; offerLabel: string; link: string | null;
  codeMode: "none" | "shared" | "unique"; sharedCode: string | null; stock: number | null; limitPerPerson: number; eligibility: "all" | "students"; active: boolean;
};
export type BenefitFull = BenefitInput & { id: string; slug: string; example: boolean };

const slugify = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50);

export async function listBenefitsFull(): Promise<BenefitFull[]> {
  if (local()) {
    return withLocal(
      (d) =>
        d.benefits.map((b) => ({
          id: String(b.id), slug: String(b.slug), title: String(b.title), partner: String(b.partner), category: String(b.category),
          description: String(b.description ?? ""), howToUse: String(b.howToUse ?? ""), offerLabel: String(b.offerLabel), link: (b.link as string) ?? null,
          codeMode: b.codeMode as BenefitInput["codeMode"], sharedCode: (b.sharedCode as string) ?? null, stock: b.stock == null ? null : Number(b.stock),
          limitPerPerson: Number(b.limitPerPerson ?? 1), eligibility: b.eligibility as BenefitInput["eligibility"], active: !!b.active, example: !!b.example,
        })),
      false,
    );
  }
  const { data, error } = await db().from("benefits").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((b: Row) => ({
    id: String(b.id), slug: String(b.slug), title: String(b.title), partner: String(b.partner), category: String(b.category),
    description: String(b.description ?? ""), howToUse: String(b.how_to_use ?? ""), offerLabel: String(b.offer_label), link: (b.link as string) ?? null,
    codeMode: b.code_mode as BenefitInput["codeMode"], sharedCode: (b.shared_code as string) ?? null, stock: b.stock == null ? null : Number(b.stock),
    limitPerPerson: Number(b.limit_per_person ?? 1), eligibility: b.eligibility as BenefitInput["eligibility"], active: !!b.active, example: false,
  }));
}

export async function saveBenefit(input: BenefitInput, id: string | null): Promise<string> {
  if (local()) {
    return withLocal((d) => {
      if (id) {
        const b = d.benefits.find((x) => x.id === id);
        if (!b) throw new Error("nao_encontrado");
        Object.assign(b, input);
        return id;
      }
      const nid = randomUUID();
      d.benefits.unshift({ ...input, id: nid, slug: `${slugify(input.title)}-${nid.slice(0, 4)}`, visibleFrom: null, visibleUntil: null, example: false, createdAt: now() });
      return nid;
    });
  }
  const row = {
    title: input.title, partner: input.partner, category: input.category, description: input.description, how_to_use: input.howToUse,
    offer_label: input.offerLabel, link: input.link, code_mode: input.codeMode, shared_code: input.codeMode === "shared" ? input.sharedCode : null,
    stock: input.stock, limit_per_person: input.limitPerPerson, eligibility: input.eligibility, active: input.active,
  };
  if (id) {
    const { error } = await db().from("benefits").update(row).eq("id", id);
    if (error) throw error;
    return id;
  }
  const { data, error } = await db().from("benefits").insert({ ...row, slug: `${slugify(input.title)}-${randomUUID().slice(0, 4)}` }).select("id").single();
  if (error) throw error;
  return String(data.id);
}

export async function setRedemptionStatus(id: string, status: "resgatado" | "utilizado" | "cancelado") {
  if (local()) {
    return withLocal((d) => {
      const r = d.redemptions.find((x) => x.id === id);
      if (!r) throw new Error("nao_encontrado");
      r.status = status;
    });
  }
  const { error } = await db().from("benefit_redemptions").update({ status }).eq("id", id);
  if (error) throw error;
}

// ── Ficha completa ──────────────────────────────────────────────────────────
export type AthleteFile = {
  athlete: { id: string; fullName: string; email: string; phone: string; city: string | null; state: string | null; boraIdMatch: string; createdAt: string };
  lead: { id: string; stage: string; commercialStatus: string; profile: string | null; coupon: string | null; channel: string | null; viaCoach: boolean; utm: Record<string, string | null>; landingPage: string | null; referrer: string | null; revenue: number; createdAt: string; flags: Record<string, boolean>; ownerId: string | null; ownerName: string | null; nextActionAt: string | null; nextAction: string | null; lostReason: string | null; lastTouchAt: string | null };
  notes: { id: string; kind: string; body: string; authorName: string | null; at: string }[];
  hasPassword: boolean;
  assessment: { status: string; answers: Record<string, string>; result: Row | null; startedAt: string | null; completedAt: string | null } | null;
  consents: { purpose: string; granted: boolean; version: string; source: string; at: string }[];
  contacts: { reason: string; at: string }[];
  member: { lastLoginAt: string | null; prepStartAt: string | null; runyStatus: string; instagram: string | null } | null;
  workouts: { date: string; modality: string; km: number; min: number; source: string }[];
  redemptions: { id: string; benefit: string; status: string; code: string | null; at: string }[];
  events: { name: string; at: string; path: string | null; props: Row }[];
};

export async function athleteFile(leadId: string): Promise<AthleteFile | null> {
  if (local()) {
    return withLocal((d) => {
      const l = d.leads.find((x) => x.id === leadId);
      if (!l) return null;
      const a = d.athletes.find((x) => x.id === l.athleteId) ?? {};
      const m = d.members.find((x) => x.athleteId === l.athleteId);
      const as = d.assessments.filter((x) => x.leadId === leadId).sort((x, y) => String(y.completedAt ?? "").localeCompare(String(x.completedAt ?? "")))[0];
      const attr = (l.attribution ?? {}) as Row;
      const cons = (l.consents ?? {}) as Row;
      const res = (as?.result ?? null) as Row | null;
      const benefitOf = new Map(d.benefits.map((b) => [b.id, String(b.title)]));
      return {
        athlete: { id: String(l.athleteId), fullName: String(a.fullName ?? ""), email: String(a.email ?? ""), phone: String(a.phone ?? ""), city: (m?.city as string) ?? null, state: (m?.state as string) ?? null, boraIdMatch: String(l.boraIdMatch ?? "none"), createdAt: String(a.createdAt ?? l.createdAt) },
        lead: {
          id: leadId, stage: String(l.stage), commercialStatus: String(l.commercialStatus ?? "new"), profile: (res?.profile as string) ?? null, coupon: (l.coupon as string) ?? null,
          channel: (attr.channel as string) ?? null, viaCoach: !!attr.viaCoach, landingPage: (attr.landingPage as string) ?? null, referrer: (attr.referrer as string) ?? null, revenue: 0, createdAt: String(l.createdAt),
          utm: { source: (attr.utmSource as string) ?? null, medium: (attr.utmMedium as string) ?? null, campaign: (attr.utmCampaign as string) ?? null, content: (attr.utmContent as string) ?? null, term: (attr.utmTerm as string) ?? null },
          flags: ((res?.flags ?? {}) as Record<string, boolean>),
          ownerId: (l.ownerId as string) ?? null, ownerName: (l.ownerName as string) ?? null, nextActionAt: (l.nextActionAt as string) ?? null, nextAction: (l.nextAction as string) ?? null, lostReason: (l.lostReason as string) ?? null, lastTouchAt: (l.lastTouchAt as string) ?? null,
        },
        notes: d.leadNotes.filter((n) => n.leadId === leadId).map((n) => ({ id: String(n.id), kind: String(n.kind), body: String(n.body), authorName: (n.authorName as string) ?? null, at: String(n.createdAt) })).sort((x, y) => y.at.localeCompare(x.at)),
        hasPassword: !!(a as Row).passwordHash,
        assessment: as ? { status: String(as.status), answers: (as.answers as Record<string, string>) ?? {}, result: res, startedAt: null, completedAt: (as.completedAt as string) ?? null } : null,
        consents: Object.keys(cons).length
          ? [
              { purpose: "privacy_notice", granted: !!(cons.privacyNotice ?? cons.privacy_notice), version: String(cons.version ?? ""), source: String(cons.source ?? "triathlon-brasilia-form"), at: String(cons.at ?? l.createdAt) },
              { purpose: "service_contact", granted: !!(cons.serviceContact ?? cons.service_contact), version: String(cons.version ?? ""), source: String(cons.source ?? "triathlon-brasilia-form"), at: String(cons.at ?? l.createdAt) },
              { purpose: "marketing", granted: !!cons.marketing, version: String(cons.version ?? ""), source: String(cons.source ?? "triathlon-brasilia-form"), at: String(cons.at ?? l.createdAt) },
            ]
          : [],
        contacts: d.contacts.filter((c) => c.leadId === leadId).map((c) => ({ reason: String(c.reason), at: String(c.createdAt) })),
        member: m ? { lastLoginAt: (m.lastLoginAt as string) ?? null, prepStartAt: (m.prepStartAt as string) ?? null, runyStatus: String(m.runyStatus ?? "not_connected"), instagram: (m.instagram as string) ?? null } : null,
        workouts: d.workouts.filter((w) => w.athleteId === l.athleteId).map((w) => ({ date: String(w.date), modality: String(w.modality), km: Number(w.distanceKm), min: Number(w.durationMin), source: String(w.source) })).sort((x, y) => y.date.localeCompare(x.date)),
        redemptions: d.redemptions.filter((r) => r.athleteId === l.athleteId).map((r) => ({ id: String(r.id), benefit: benefitOf.get(r.benefitId) ?? "—", status: String(r.status), code: (r.code as string) ?? null, at: String(r.createdAt) })),
        events: d.events.filter((e) => e.leadId === leadId).slice(-200).reverse().map((e) => ({ name: String(e.name), at: String(e.timestamp), path: (e.path as string) ?? null, props: (e.props as Row) ?? {} })),
      } satisfies AthleteFile;
    }, false);
  }
  const { data: l, error } = await db().from("leads").select("*").eq("id", leadId).maybeSingle();
  if (error) throw error;
  if (!l) return null;
  const aid = String(l.athlete_id);
  const [a, m, as, cons, cts, ws, rs, evs, bs, nts] = await Promise.all([
    db().from("athletes").select("id,full_name,email,phone,bora_id_match,city,state,created_at,password_set_at").eq("id", aid).single(),
    db().from("members").select("*").eq("athlete_id", aid).maybeSingle(),
    db().from("assessments").select("*").eq("lead_id", leadId).order("started_at", { ascending: false }).limit(1),
    db().from("consents").select("*").eq("lead_id", leadId).order("created_at"),
    db().from("contact_requests").select("*").eq("lead_id", leadId).order("created_at"),
    db().from("workouts").select("date,modality,distance_km,duration_min,source").eq("athlete_id", aid).order("date", { ascending: false }),
    db().from("benefit_redemptions").select("*").eq("athlete_id", aid).order("created_at", { ascending: false }),
    db().from("events").select("name,created_at,path,props").eq("lead_id", leadId).order("created_at", { ascending: false }).limit(200),
    db().from("benefits").select("id,title"),
    db().from("lead_notes").select("id,kind,body,author_name,created_at").eq("lead_id", leadId).order("created_at", { ascending: false }).limit(300),
  ]);
  for (const r of [a, m, as, cons, cts, ws, rs, evs, bs, nts]) if (r.error) throw r.error;
  const A = a.data as Row;
  const M = m.data as Row | null;
  const S = ((as.data ?? []) as Row[])[0];
  const benefitOf = new Map(((bs.data ?? []) as Row[]).map((b) => [String(b.id), String(b.title)]));
  return {
    athlete: { id: aid, fullName: String(A.full_name), email: String(A.email), phone: String(A.phone), city: (A.city as string) ?? (M?.city as string) ?? null, state: (A.state as string) ?? (M?.state as string) ?? null, boraIdMatch: String(A.bora_id_match), createdAt: String(A.created_at) },
    lead: {
      id: leadId, stage: String(l.stage), commercialStatus: String(l.commercial_status), profile: (l.profile as string) ?? null, coupon: (l.coupon as string) ?? null,
      channel: (l.channel as string) ?? null, viaCoach: !!l.via_coach, landingPage: (l.landing_page as string) ?? null, referrer: (l.referrer as string) ?? null,
      revenue: l.revenue == null ? 0 : Number(l.revenue), createdAt: String(l.created_at),
      utm: { source: l.utm_source as string, medium: l.utm_medium as string, campaign: l.utm_campaign as string, content: l.utm_content as string, term: l.utm_term as string },
      flags: { registeredWithoutCoach: !!l.registered_without_coach, beginner: !!l.beginner, experienced: !!l.experienced, needsBike: !!l.needs_bike },
      ownerId: (l.owner_id as string) ?? null, ownerName: (l.owner_name as string) ?? null, nextActionAt: (l.next_action_at as string) ?? null, nextAction: (l.next_action as string) ?? null, lostReason: (l.lost_reason as string) ?? null, lastTouchAt: (l.last_touch_at as string) ?? null,
    },
    notes: ((nts.data ?? []) as Row[]).map((n) => ({ id: String(n.id), kind: String(n.kind), body: String(n.body), authorName: (n.author_name as string) ?? null, at: String(n.created_at) })),
    hasPassword: !!A.password_set_at,
    assessment: S ? { status: String(S.status), answers: (S.answers as Record<string, string>) ?? {}, result: (S.result as Row) ?? null, startedAt: (S.started_at as string) ?? null, completedAt: (S.completed_at as string) ?? null } : null,
    consents: ((cons.data ?? []) as Row[]).map((c) => ({ purpose: String(c.purpose), granted: !!c.granted, version: String(c.version), source: String(c.source), at: String(c.created_at) })),
    contacts: ((cts.data ?? []) as Row[]).map((c) => ({ reason: String(c.reason), at: String(c.created_at) })),
    member: M ? { lastLoginAt: (M.last_login_at as string) ?? null, prepStartAt: (M.prep_start_at as string) ?? null, runyStatus: String(M.runy_status), instagram: (M.instagram as string) ?? null } : null,
    workouts: ((ws.data ?? []) as Row[]).map((w) => ({ date: String(w.date), modality: String(w.modality), km: Number(w.distance_km), min: Number(w.duration_min), source: String(w.source) })),
    redemptions: ((rs.data ?? []) as Row[]).map((r) => ({ id: String(r.id), benefit: benefitOf.get(String(r.benefit_id)) ?? "—", status: String(r.status), code: (r.code as string) ?? null, at: String(r.created_at) })),
    events: ((evs.data ?? []) as Row[]).map((e) => ({ name: String(e.name), at: String(e.created_at), path: (e.path as string) ?? null, props: (e.props as Row) ?? {} })),
  };
}
