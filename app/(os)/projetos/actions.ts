"use server";
// Ações do módulo Projetos Bora. Cada uma confere a permissão do membro, grava e registra na auditoria do OS.
import { revalidatePath } from "next/cache";
import { actionAuth, assertStepUp } from "@/lib/auth";
import { fail, type ActionResult } from "@/lib/errors";
import * as store from "@/lib/projetos/store";
import { STATUSES, type ItemKind, type PLink, type ProjectStatus } from "@/lib/projetos/types";
import { TRI_SECTIONS, type TriKey } from "@/lib/projetos/configs/bora-triathlon";

type Auth = Awaited<ReturnType<typeof actionAuth>>;
const actor = (a: Auth) => ({ id: a.member.user_id, name: a.member.full_name || a.member.email });

async function audit(a: Auth, action: string, entity: string, id: string | null, meta: Record<string, unknown> = {}) {
  try {
    await a.db.schema("os").rpc("log_event", { p_action: action, p_entity: entity, p_entity_id: id, p_meta: meta });
  } catch {
    /* auditoria fora do ar não bloqueia a ação */
  }
}
const refresh = () => revalidatePath("/projetos", "layout");
const ok = <T,>(data: T): ActionResult<T> => ({ ok: true, data });

export async function newFolder(name: string): Promise<ActionResult<{ id: string }>> {
  try {
    const a = await actionAuth("proj.edit");
    const f = await store.createFolder(name);
    await audit(a, "projetos.folder.create", "projetos.folders", f.id, { name: f.name });
    refresh();
    return ok({ id: f.id });
  } catch (e) {
    return fail(e);
  }
}

export async function renameFolder(id: string, name: string): Promise<ActionResult<null>> {
  try {
    const a = await actionAuth("proj.edit");
    await store.renameFolder(id, name);
    await audit(a, "projetos.folder.rename", "projetos.folders", id, { name });
    refresh();
    return ok(null);
  } catch (e) {
    return fail(e);
  }
}

export type ProjectForm = {
  name: string;
  folderId: string;
  status: ProjectStatus;
  summary: string;
  objective: string;
  whereStopped: string;
  nextStep: string;
  people: string;
  siteUrl: string;
  codePath: string;
  vercelProject: string;
  links: PLink[];
};

const cut = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);

export async function saveProject(id: string, f: ProjectForm): Promise<ActionResult<null>> {
  try {
    const a = await actionAuth("proj.edit");
    const name = cut(f.name, 80);
    if (name.length < 2) throw new Error("invalido: nome_projeto");
    if (!STATUSES.some((s) => s.id === f.status)) throw new Error("invalido: status");
    const site = cut(f.siteUrl, 300);
    if (site && !/^https?:\/\//.test(site)) throw new Error("invalido: link");
    const links = (Array.isArray(f.links) ? f.links : [])
      .map((l) => ({ label: cut(l?.label, 40), url: cut(l?.url, 300) }))
      .filter((l) => l.label && /^https?:\/\//.test(l.url))
      .slice(0, 12);
    await store.updateProject(
      id,
      {
        name,
        folderId: cut(f.folderId, 60),
        status: f.status,
        summary: cut(f.summary, 240),
        objective: cut(f.objective, 3000),
        whereStopped: cut(f.whereStopped, 4000),
        nextStep: cut(f.nextStep, 3000),
        people: cut(f.people, 400),
        siteUrl: site || null,
        codePath: cut(f.codePath, 200) || null,
        vercelProject: cut(f.vercelProject, 80) || null,
        links,
      },
      actor(a),
    );
    await audit(a, "projetos.project.update", "projetos.projects", id, { status: f.status });
    refresh();
    return ok(null);
  } catch (e) {
    return fail(e);
  }
}

export async function moveProject(id: string, folderId: string): Promise<ActionResult<null>> {
  try {
    const a = await actionAuth("proj.edit");
    await store.updateProject(id, { folderId }, actor(a));
    await audit(a, "projetos.project.move", "projetos.projects", id, { folderId });
    refresh();
    return ok(null);
  } catch (e) {
    return fail(e);
  }
}

export async function addItem(projectId: string, kind: ItemKind, text: string, why: string, date: string): Promise<ActionResult<null>> {
  try {
    const a = await actionAuth("proj.edit");
    if (!["pendencia", "decisao", "marco"].includes(kind)) throw new Error("invalido: tipo");
    const d = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : new Date().toISOString().slice(0, 10);
    const it = await store.addItem(projectId, kind, text, why, actor(a).name, d);
    await audit(a, "projetos.item.add", "projetos.items", it.id, { projectId, kind });
    refresh();
    return ok(null);
  } catch (e) {
    return fail(e);
  }
}

export async function toggleItem(id: string, value: boolean): Promise<ActionResult<null>> {
  try {
    const a = await actionAuth("proj.edit");
    await store.setItemDone(id, value);
    await audit(a, "projetos.item.toggle", "projetos.items", id, { done: value });
    refresh();
    return ok(null);
  } catch (e) {
    return fail(e);
  }
}

export async function deleteItem(id: string): Promise<ActionResult<null>> {
  try {
    const a = await actionAuth("proj.edit");
    await store.removeItem(id);
    await audit(a, "projetos.item.delete", "projetos.items", id);
    refresh();
    return ok(null);
  } catch (e) {
    return fail(e);
  }
}

const FIELD: Record<string, string> = {
  plans: "Planos", benefits: "Benefícios", blackFriday: "Black Friday", coupon: "Cupom", checkoutUrls: "Links de pagamento",
  teamWhatsapp: "WhatsApp da equipe", privacy: "Aviso de privacidade", terms: "Termos de uso", boraIdLogin: "Entrar com BORA ID", bio: "Fatos do treinador",
  name: "nome", monthlyPrice: "valor mensal", upfrontPix: "valor à vista", billingNote: "texto abaixo do preço", label: "texto", value: "fato",
  discountValue: "valor do desconto", offerStartAt: "início", offerEndAt: "fim", code: "código", startAt: "início", endAt: "fim",
};
/** "checkoutUrls.anual" vira "Links de pagamento, anual". Linhas de lista viram "linha 2". */
function friendly(i: { path: PropertyKey[]; message: string } | undefined) {
  if (!i) return "um campo";
  const where = i.path.map((p) => (typeof p === "number" ? `linha ${p + 1}` : FIELD[String(p)] ?? String(p))).join(", ");
  return `${where || "um campo"}. ${i.message}`;
}

/** Avisa o site para refazer as páginas na hora, sem esperar o ciclo de 5 minutos. */
async function pingSite(): Promise<"ok" | "erro" | "sem_config"> {
  const url = (process.env.TRI_PUBLIC_URL ?? "").replace(/\/$/, "");
  const secret = process.env.TRI_REVALIDATE_SECRET;
  if (!url || !secret) return "sem_config";
  try {
    const r = await fetch(`${url}/api/revalidate`, { method: "POST", headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(8000) });
    return r.ok ? "ok" : "erro";
  } catch {
    return "erro";
  }
}

export async function saveTriConfig(projectId: string, key: TriKey, value: unknown, expectedVersion: number): Promise<ActionResult<{ version: number; site: string }>> {
  try {
    const a = await actionAuth("proj.config.edit");
    // Preço, oferta e links no ar: em produção, pede o código do autenticador dos últimos 10 minutos.
    if (process.env.NODE_ENV === "production") await assertStepUp();
    const section = TRI_SECTIONS[key];
    if (!section) throw new Error("invalido: secao");
    const parsed = section.schema.safeParse(value);
    if (!parsed.success) throw new Error(`invalido_config: ${friendly(parsed.error.issues[0])}`);
    const c = await store.saveConfig(projectId, key, parsed.data, expectedVersion, actor(a));
    await audit(a, "projetos.config.save", "projetos.configs", projectId, { key, version: c.version });
    const site = await pingSite();
    refresh();
    return ok({ version: c.version, site });
  } catch (e) {
    return fail(e);
  }
}
