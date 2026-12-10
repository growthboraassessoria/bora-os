"use server";
// Ações do módulo Triathlon: cadastro pela equipe, estágio, início da preparação, benefícios, resgates,
// WhatsApp de vendas e "entrar como o atleta". Cada uma confere a permissão e registra na auditoria do OS.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionAuth, assertStepUp } from "@/lib/auth";
import { fail, type ActionResult } from "@/lib/errors";
import * as admin from "@/lib/triathlon/admin";
import { passwordLink, supportLink } from "@/lib/triathlon/support";
import * as projetos from "@/lib/projetos/store";
import { linksSchema, TRI_DEFAULTS } from "@/lib/projetos/configs/bora-triathlon";
import { COMMERCIAL_LABEL, STAGE_LABEL } from "@/lib/triathlon/types";

type Auth = Awaited<ReturnType<typeof actionAuth>>;
const who = (a: Auth) => a.member.full_name || a.member.email;
async function audit(a: Auth, action: string, entity: string, id: string | null, meta: Record<string, unknown> = {}) {
  try {
    await a.db.schema("os").rpc("log_event", { p_action: action, p_entity: entity, p_entity_id: id, p_meta: meta });
  } catch {
    /* auditoria fora do ar não bloqueia */
  }
}
const refresh = () => revalidatePath("/triathlon", "layout");
const stepUpInProd = async () => {
  if (process.env.NODE_ENV === "production") await assertStepUp();
};

const newAthlete = z.object({
  fullName: z.string().trim().min(5, "invalido: nome").max(120).refine((v) => v.split(/\s+/).length >= 2, "invalido: nome"),
  email: z.string().trim().toLowerCase().email("invalido: email").max(160),
  phone: z.string().transform((v) => v.replace(/\D/g, "")).refine((v) => /^\d{10,11}$/.test(v), "invalido: telefone"),
  city: z.string().trim().max(80).transform((v) => v || null),
  state: z.string().trim().toUpperCase().max(2).transform((v) => v || null),
  stage: z.enum(admin.STAGE_IDS),
  coupon: z.string().trim().toUpperCase().max(24).transform((v) => v || null),
  marketing: z.boolean(),
  authorized: z.literal(true, { message: "invalido: autorizacao" }),
});

export async function createAthleteAction(input: z.input<typeof newAthlete>): Promise<ActionResult<{ leadId: string }>> {
  try {
    const a = await actionAuth("tri.leads.manage");
    const p = newAthlete.safeParse(input);
    if (!p.success) throw new Error(p.error.issues[0]?.message ?? "invalido");
    const { leadId, athleteId } = await admin.createAthlete(p.data, who(a));
    await audit(a, "tri.athlete.create", "tri.leads", leadId, { athleteId, stage: p.data.stage });
    refresh();
    return { ok: true, data: { leadId } };
  } catch (e) {
    return fail(e);
  }
}

export async function updateLeadAction(leadId: string, patch: { stage?: string; commercialStatus?: string }): Promise<ActionResult<null>> {
  try {
    const a = await actionAuth("tri.leads.manage");
    if (patch.stage && !(admin.STAGE_IDS as readonly string[]).includes(patch.stage)) throw new Error("invalido: estagio");
    if (patch.commercialStatus && !(admin.COMMERCIAL_IDS as readonly string[]).includes(patch.commercialStatus)) throw new Error("invalido: situacao");
    await admin.updateLead(leadId, patch);
    await audit(a, "tri.lead.update", "tri.leads", leadId, patch);
    const label = patch.commercialStatus ? `Situação: ${COMMERCIAL_LABEL[patch.commercialStatus] ?? patch.commercialStatus}` : patch.stage ? `Etapa: ${STAGE_LABEL[patch.stage] ?? patch.stage}` : null;
    if (label) await admin.addNote(leadId, "sistema", label, { id: a.member.user_id, name: who(a) }).catch(() => undefined);
    refresh();
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

const uuid = /^[0-9a-f-]{36}$/i;
/** "2026-11-28T09:00" (campo do navegador, sem fuso) vira horário de Brasília. */
const brIso = (v: string) => {
  const t = /([zZ]|[+-]\d\d:\d\d)$/.test(v) ? v : /^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T09:00:00-03:00` : `${v.length === 16 ? `${v}:00` : v}-03:00`;
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) throw new Error("invalido: data");
  return d.toISOString();
};

/** Muda a situação no funil de gestão. "Perdido" pede o motivo. */
export async function setStatusAction(leadId: string, status: string, lostReason?: string): Promise<ActionResult<null>> {
  try {
    const a = await actionAuth("tri.leads.manage");
    if (!uuid.test(leadId)) throw new Error("invalido");
    if (!(admin.COMMERCIAL_IDS as readonly string[]).includes(status)) throw new Error("invalido: situacao");
    const reason = (lostReason ?? "").trim().slice(0, 200);
    if (status === "lost" && !reason) return { ok: false, error: "Informe o motivo da perda." };
    await admin.updateLead(leadId, { commercialStatus: status });
    await admin.updateCrm(leadId, { lostReason: status === "lost" ? reason : null, ...(status === "won" || status === "lost" ? { nextActionAt: null, nextAction: null } : {}) });
    await admin.addNote(leadId, "sistema", `Situação: ${COMMERCIAL_LABEL[status] ?? status}${status === "lost" ? ` · ${reason}` : ""}`, { id: a.member.user_id, name: who(a) }).catch(() => undefined);
    await audit(a, "tri.lead.status", "tri.leads", leadId, { status, lostReason: reason || null });
    refresh();
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

/** Responsável e próximo passo. owner "me" = quem está logado. */
export async function updateCrmAction(leadId: string, input: { owner?: string | null; nextActionAt?: string | null; nextAction?: string | null }): Promise<ActionResult<null>> {
  try {
    const a = await actionAuth("tri.leads.manage");
    if (!uuid.test(leadId)) throw new Error("invalido");
    const p: admin.CrmPatch = {};
    const notes: string[] = [];
    if ("owner" in input) {
      if (!input.owner) {
        p.ownerId = null;
        p.ownerName = null;
        notes.push("Sem responsável");
      } else {
        const id = input.owner === "me" ? a.member.user_id : input.owner;
        if (!uuid.test(id)) throw new Error("invalido: responsavel");
        const team = id === a.member.user_id ? [{ id, name: who(a) }] : await admin.listTeam();
        const m = team.find((t) => t.id === id);
        if (!m) throw new Error("invalido: responsavel");
        p.ownerId = m.id;
        p.ownerName = m.name;
        notes.push(`Responsável: ${m.name}`);
      }
    }
    if ("nextActionAt" in input) {
      p.nextActionAt = input.nextActionAt ? brIso(input.nextActionAt) : null;
    }
    if ("nextAction" in input) p.nextAction = (input.nextAction ?? "").trim().slice(0, 160) || null;
    if ("nextActionAt" in input || "nextAction" in input) {
      notes.push(p.nextActionAt ? `Próximo passo: ${p.nextAction ?? "contato"} em ${new Date(p.nextActionAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}` : "Próximo passo removido");
    }
    await admin.updateCrm(leadId, p);
    for (const n of notes) await admin.addNote(leadId, "sistema", n, { id: a.member.user_id, name: who(a) }).catch(() => undefined);
    await audit(a, "tri.lead.crm", "tri.leads", leadId, { owner: p.ownerName ?? null, nextActionAt: p.nextActionAt ?? null });
    refresh();
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

/** Registra um contato ou anotação. Contato de verdade pode já marcar o próximo passo e mover "Novo" para "Em contato". */
export async function addNoteAction(leadId: string, kind: string, body: string, next?: { at: string | null; what: string | null }): Promise<ActionResult<null>> {
  try {
    const a = await actionAuth("tri.leads.manage");
    if (!uuid.test(leadId)) throw new Error("invalido");
    if (!(admin.NOTE_KIND_IDS as readonly string[]).includes(kind) || kind === "sistema") throw new Error("invalido: tipo");
    const text = body.trim().slice(0, 2000);
    if (!text) return { ok: false, error: "Escreva o que aconteceu." };
    await admin.addNote(leadId, kind as (typeof admin.NOTE_KIND_IDS)[number], text, { id: a.member.user_id, name: who(a) });
    if (kind !== "nota") {
      const f = await admin.athleteFile(leadId);
      if (f && f.lead.commercialStatus === "new") {
        await admin.updateLead(leadId, { commercialStatus: "in_contact" });
        await admin.addNote(leadId, "sistema", "Situação: Em contato", { id: a.member.user_id, name: who(a) }).catch(() => undefined);
      }
      if (f && !f.lead.ownerId) await admin.updateCrm(leadId, { ownerId: a.member.user_id, ownerName: who(a) });
    }
    if (next) {
      await admin.updateCrm(leadId, { nextActionAt: next.at ? brIso(next.at) : null, nextAction: (next.what ?? "").trim().slice(0, 160) || null });
    }
    await audit(a, "tri.lead.note", "tri.leads", leadId, { kind });
    refresh();
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

export async function setPrepStartAction(athleteId: string, date: string | null): Promise<ActionResult<null>> {
  try {
    const a = await actionAuth("tri.leads.manage");
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("invalido: data");
    await admin.setPrepStart(athleteId, date);
    await audit(a, "tri.member.prep_start", "tri.members", athleteId, { date });
    refresh();
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

const benefit = z.object({
  title: z.string().trim().min(3).max(80),
  partner: z.string().trim().min(2).max(80),
  category: z.enum(admin.BENEFIT_CATEGORIES),
  description: z.string().trim().max(600),
  howToUse: z.string().trim().max(600),
  offerLabel: z.string().trim().min(2).max(40),
  link: z.string().trim().max(300).transform((v) => v || null).refine((v) => v === null || /^https:\/\//.test(v), "invalido: link"),
  codeMode: z.enum(["none", "shared", "unique"]),
  sharedCode: z.string().trim().max(40).transform((v) => v || null),
  stock: z.number().int().min(0).max(100000).nullable(),
  limitPerPerson: z.number().int().min(1).max(50),
  eligibility: z.enum(["all", "students"]),
  active: z.boolean(),
});

export async function saveBenefitAction(input: z.input<typeof benefit>, id: string | null): Promise<ActionResult<{ id: string }>> {
  try {
    const a = await actionAuth("tri.area.manage");
    const p = benefit.safeParse(input);
    if (!p.success) throw new Error(`invalido_config: ${p.error.issues[0]?.path.join(".")}. ${p.error.issues[0]?.message}`);
    if (p.data.codeMode === "shared" && !p.data.sharedCode) throw new Error("invalido_config: código. Informe o código do cupom.");
    const nid = await admin.saveBenefit(p.data, id);
    await audit(a, id ? "tri.benefit.update" : "tri.benefit.create", "tri.benefits", nid, { title: p.data.title, active: p.data.active });
    refresh();
    return { ok: true, data: { id: nid } };
  } catch (e) {
    return fail(e);
  }
}

export async function setRedemptionAction(id: string, status: "resgatado" | "utilizado" | "cancelado"): Promise<ActionResult<null>> {
  try {
    const a = await actionAuth("tri.area.manage");
    if (!["resgatado", "utilizado", "cancelado"].includes(status)) throw new Error("invalido: status");
    await admin.setRedemptionStatus(id, status);
    await audit(a, "tri.redemption.status", "tri.benefit_redemptions", id, { status });
    refresh();
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

/** Link de uso rápido para ver a área como o atleta (só leitura no site). */
export async function supportLinkAction(athleteId: string, leadId: string): Promise<ActionResult<{ url: string }>> {
  try {
    const a = await actionAuth("tri.support");
    await stepUpInProd();
    if (!/^[0-9a-f-]{36}$/i.test(athleteId)) throw new Error("invalido");
    const url = supportLink(athleteId, who(a));
    await audit(a, "tri.support.view_as", "tri.athletes", athleteId, { leadId });
    return { ok: true, data: { url } };
  } catch (e) {
    return fail(e);
  }
}

/** Link para o atleta criar uma senha nova (esqueceu ou nunca criou). Volta o link e a mensagem pronta para o WhatsApp dele. */
export async function passwordLinkAction(leadId: string): Promise<ActionResult<{ url: string; whatsapp: string | null }>> {
  try {
    const a = await actionAuth("tri.leads.manage");
    await stepUpInProd();
    if (!/^[0-9a-f-]{36}$/i.test(leadId)) throw new Error("invalido");
    const f = await admin.athleteFile(leadId);
    if (!f) throw new Error("nao_encontrado");
    const url = passwordLink(f.athlete.id);
    const first = f.athlete.fullName.split(" ")[0] ?? "";
    const text = `Oi, ${first}! Aqui é do time BORA TRI. Use este link para criar a sua senha da área do atleta (vale 48 horas): ${url}`;
    const digits = f.athlete.phone.replace(/\D/g, "");
    const whatsapp = digits.length >= 10 ? `https://wa.me/${digits.startsWith("55") ? digits : `55${digits}`}?text=${encodeURIComponent(text)}` : null;
    await audit(a, "tri.password_link", "tri.athletes", f.athlete.id, { leadId });
    return { ok: true, data: { url, whatsapp } };
  } catch (e) {
    return fail(e);
  }
}

// ── WhatsApp do time de vendas (vai para o site pela configuração do Projetos Bora) ──
const SITE_SLUG = "bora-triathlon-70-3-brasilia";

/** Grava parte da configuração "links" do site (versionada) e avisa o site para atualizar na hora. */
async function saveLinksPart(
  patch: Partial<import("@/lib/projetos/configs/bora-triathlon").LinksConfig>,
  invalid: string,
  event: string,
  meta: (l: import("@/lib/projetos/configs/bora-triathlon").LinksConfig) => Record<string, unknown>,
): Promise<ActionResult<{ site: string }>> {
  try {
    const a = await actionAuth("tri.area.manage");
    await stepUpInProd();
    const snap = await projetos.snapshot();
    const p = snap.projects.find((x) => x.slug === SITE_SLUG);
    if (!p) throw new Error("nao_encontrado");
    const c = snap.configs.find((x) => x.projectId === p.id && x.key === "links");
    const cur = c ? linksSchema.safeParse(c.value) : null;
    const base = cur?.success ? cur.data : TRI_DEFAULTS.links;
    const next = linksSchema.safeParse({ ...base, ...patch });
    if (!next.success) throw new Error(`invalido_config: ${invalid}`);
    const saved = await projetos.saveConfig(p.id, "links", next.data, c?.version ?? 0, { id: a.member.user_id, name: who(a) });
    await audit(a, event, "projetos.configs", p.id, { version: saved.version, ...meta(next.data) });
    let site = "sem_config";
    const pub = (process.env.TRI_PUBLIC_URL ?? "").replace(/\/$/, "");
    if (pub && process.env.TRI_REVALIDATE_SECRET) {
      try {
        const r = await fetch(`${pub}/api/revalidate`, { method: "POST", headers: { Authorization: `Bearer ${process.env.TRI_REVALIDATE_SECRET}` }, signal: AbortSignal.timeout(8000) });
        site = r.ok ? "ok" : "erro";
      } catch {
        site = "erro";
      }
    }
    refresh();
    return { ok: true, data: { site } };
  } catch (e) {
    return fail(e);
  }
}

export async function saveSalesWhatsappAction(url: string): Promise<ActionResult<{ site: string }>> {
  return saveLinksPart({ teamWhatsapp: url.trim() }, "WhatsApp. Use https://wa.me/55DDDNÚMERO.", "tri.sales_whatsapp.save", (l) => ({ empty: !l.teamWhatsapp }));
}

/** Compra na área do atleta: link do checkout, nome do plano, valor total e parcelas (só quem entrou no perfil vê). */
export async function saveBuyAction(input: { url: string; plan: string; total: number; installments: number; popup: boolean }): Promise<ActionResult<{ site: string }>> {
  const total = Number(input.total);
  const installments = Math.round(Number(input.installments));
  if (!Number.isFinite(total) || total < 0) return { ok: false, error: "Valor inválido." };
  if (!Number.isFinite(installments) || installments < 1 || installments > 24) return { ok: false, error: "Parcelas: de 1 a 24." };
  return saveLinksPart(
    { buyUrl: input.url.trim(), buyPlan: input.plan.trim(), buyTotal: Math.round(total * 100) / 100, buyInstallments: installments, buyPopup: !!input.popup },
    "link de compra. Use um link https (ex.: o checkout da Runy).",
    "tri.buy.save",
    (l) => ({ empty: !l.buyUrl, total: l.buyTotal, installments: l.buyInstallments }),
  );
}

/** Grupo do projeto ao terminar o cadastro: link de convite e modo (desligado, pop-up ou redirecionar). */
export async function saveGroupAction(url: string, mode: "off" | "popup" | "redirect"): Promise<ActionResult<{ site: string }>> {
  if (!["off", "popup", "redirect"].includes(mode)) return { ok: false, error: "Modo inválido." };
  if (mode !== "off" && !url.trim()) return { ok: false, error: "Cole o link do grupo antes de ligar o pop-up ou o redirecionamento." };
  return saveLinksPart({ groupUrl: url.trim(), groupMode: mode }, "link do grupo. Use o convite https://chat.whatsapp.com/…", "tri.group.save", (l) => ({ mode: l.groupMode, empty: !l.groupUrl }));
}
