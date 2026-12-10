// Dados do módulo Projetos Bora.
// Produção: schema "projetos" do banco (service_role; quem chama já conferiu a permissão do membro).
// Desenvolvimento: com PROJETOS_LOCAL_FILE, lê e grava um JSON local (mesmo padrão dos módulos Loja e Triathlon).
import "server-only";
import { cache } from "react";
import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { adminClient } from "@/lib/supabase/admin";
import type { Actor, ItemKind, PConfig, PDeploySnapshot, PFolder, PItem, PProject, PSnapshot } from "./types";

export function projetosMode(): "supabase" | "local" {
  return process.env.PROJETOS_LOCAL_FILE && process.env.NODE_ENV !== "production" ? "local" : "supabase";
}

export const snapshot = cache(async (): Promise<PSnapshot> => (projetosMode() === "local" ? withLocal((d) => ({ mode: "local" as const, ...clone(d) }), false) : supabaseSnapshot()));

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const now = () => new Date().toISOString();

// =============================== Local ===============================
type LocalDb = Omit<PSnapshot, "mode">;
const EMPTY: LocalDb = { folders: [], projects: [], items: [], configs: [], history: [], deploys: [] };
const g = globalThis as typeof globalThis & { __projetosQueue?: Promise<unknown> };

async function withLocal<T>(fn: (d: LocalDb) => T, write = true): Promise<T> {
  const file = path.resolve(process.env.PROJETOS_LOCAL_FILE!);
  const run = (g.__projetosQueue ?? Promise.resolve()).then(async () => {
    let d: LocalDb;
    try {
      d = { ...EMPTY, ...JSON.parse(await fs.readFile(file, "utf8")) };
    } catch {
      d = clone(EMPTY);
    }
    const out = fn(d);
    if (write) {
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, JSON.stringify(d, null, 2));
    }
    return out;
  });
  g.__projetosQueue = run.catch(() => undefined);
  return run;
}

// =============================== Supabase ===============================
type Row = Record<string, unknown>;
const s = (v: unknown) => (v == null ? "" : String(v));
const sn = (v: unknown) => (v == null ? null : String(v));
const db = () => adminClient().schema("projetos");

function projectFromRow(r: Row): PProject {
  return {
    id: s(r.id), slug: s(r.slug), name: s(r.name), folderId: s(r.folder_id), company: s(r.company), status: s(r.status) as PProject["status"],
    summary: s(r.summary), objective: s(r.objective), whereStopped: s(r.where_stopped), nextStep: s(r.next_step), people: s(r.people),
    links: (r.links as PProject["links"]) ?? [], codePath: sn(r.code_path), vercelProject: sn(r.vercel_project), siteUrl: sn(r.site_url),
    configSchema: sn(r.config_schema), metrics: (sn(r.metrics) as PProject["metrics"]) ?? null, updatedAt: s(r.updated_at), updatedBy: s(r.updated_by),
  };
}

async function supabaseSnapshot(): Promise<PSnapshot> {
  const [f, p, i, c, h, d] = await Promise.all([
    db().from("folders").select("*").order("sort"),
    db().from("projects").select("*").order("name"),
    db().from("items").select("*").order("date", { ascending: false }),
    db().from("configs").select("*"),
    db().from("config_history").select("*").order("at", { ascending: false }).limit(200),
    db().from("deploy_snapshots").select("*"),
  ]);
  for (const r of [f, p, i, c, h, d]) if (r.error) throw r.error;
  return {
    mode: "supabase",
    folders: (f.data ?? []).map((x) => ({ id: s(x.id), name: s(x.name), sort: Number(x.sort) })),
    projects: (p.data ?? []).map(projectFromRow),
    items: (i.data ?? []).map((x) => ({
      id: s(x.id), projectId: s(x.project_id), kind: s(x.kind) as ItemKind, text: s(x.text), why: sn(x.why), who: sn(x.who),
      date: s(x.date), done: !!x.done, createdAt: s(x.created_at),
    })),
    configs: (c.data ?? []).map((x) => ({ projectId: s(x.project_id), key: s(x.key), value: x.value, version: Number(x.version), updatedAt: s(x.updated_at), updatedBy: s(x.updated_by) })),
    history: (h.data ?? []).map((x) => ({ projectId: s(x.project_id), key: s(x.key), version: Number(x.version), value: x.value, at: s(x.at), by: s(x.by) })),
    deploys: (d.data ?? []).map((x) => ({ projectId: s(x.project_id), at: s(x.at), source: s(x.source) as "cli" | "api", deployments: (x.deployments as PDeploySnapshot["deployments"]) ?? [], env: (x.env as PDeploySnapshot["env"]) ?? [] })),
  };
}

// =============================== Ações ===============================
const isLocal = () => projetosMode() === "local";

export async function createFolder(name: string) {
  const n = name.trim().slice(0, 60);
  if (n.length < 2) throw new Error("invalido: pasta");
  if (isLocal()) return withLocal((d) => {
    if (d.folders.some((f) => f.name.toLowerCase() === n.toLowerCase())) throw new Error("duplicate key");
    const f: PFolder = { id: randomUUID(), name: n, sort: (Math.max(0, ...d.folders.map((x) => x.sort)) || 0) + 10 };
    d.folders.push(f);
    return f;
  });
  const { data, error } = await db().from("folders").insert({ name: n }).select().single();
  if (error) throw error;
  return { id: s(data.id), name: s(data.name), sort: Number(data.sort) };
}

export async function renameFolder(id: string, name: string) {
  const n = name.trim().slice(0, 60);
  if (n.length < 2) throw new Error("invalido: pasta");
  if (isLocal()) return withLocal((d) => {
    const f = d.folders.find((x) => x.id === id);
    if (!f) throw new Error("nao_encontrado");
    f.name = n;
  });
  const { error } = await db().from("folders").update({ name: n }).eq("id", id);
  if (error) throw error;
}

export type ProjectPatch = Partial<Pick<PProject, "name" | "folderId" | "status" | "summary" | "objective" | "whereStopped" | "nextStep" | "people" | "links" | "siteUrl" | "codePath" | "vercelProject">>;

export async function updateProject(id: string, patch: ProjectPatch, a: Actor) {
  if (isLocal()) return withLocal((d) => {
    const p = d.projects.find((x) => x.id === id);
    if (!p) throw new Error("nao_encontrado");
    if (patch.folderId && !d.folders.some((f) => f.id === patch.folderId)) throw new Error("nao_encontrado");
    Object.assign(p, patch, { updatedAt: now(), updatedBy: a.name });
  });
  const row: Row = {};
  const map: Record<string, string> = { name: "name", folderId: "folder_id", status: "status", summary: "summary", objective: "objective", whereStopped: "where_stopped", nextStep: "next_step", people: "people", links: "links", siteUrl: "site_url", codePath: "code_path", vercelProject: "vercel_project" };
  for (const [k, v] of Object.entries(patch)) row[map[k]] = v;
  const { error } = await db().from("projects").update({ ...row, updated_at: now(), updated_by: a.name }).eq("id", id);
  if (error) throw error;
}

export async function addItem(projectId: string, kind: ItemKind, text: string, why: string | null, who: string | null, date: string) {
  const t = text.trim().slice(0, 500);
  if (t.length < 3) throw new Error("invalido: nota");
  const item: PItem = { id: randomUUID(), projectId, kind, text: t, why: why?.trim().slice(0, 500) || null, who: who?.trim().slice(0, 80) || null, date, done: false, createdAt: now() };
  if (isLocal()) return withLocal((d) => {
    if (!d.projects.some((p) => p.id === projectId)) throw new Error("nao_encontrado");
    d.items.unshift(item);
    return item;
  });
  const { error } = await db().from("items").insert({ id: item.id, project_id: projectId, kind, text: item.text, why: item.why, who: item.who, date, done: false });
  if (error) throw error;
  return item;
}

export async function setItemDone(id: string, done: boolean) {
  if (isLocal()) return withLocal((d) => {
    const it = d.items.find((x) => x.id === id);
    if (!it) throw new Error("nao_encontrado");
    it.done = done;
  });
  const { error } = await db().from("items").update({ done }).eq("id", id);
  if (error) throw error;
}

export async function removeItem(id: string) {
  if (isLocal()) return withLocal((d) => {
    d.items = d.items.filter((x) => x.id !== id);
  });
  const { error } = await db().from("items").delete().eq("id", id);
  if (error) throw error;
}

/** Grava uma configuração gerida (versão nova + histórico). `expectedVersion` evita sobrescrever edição de outra pessoa. */
export async function saveConfig(projectId: string, key: string, value: unknown, expectedVersion: number, a: Actor): Promise<PConfig> {
  if (isLocal()) return withLocal((d) => {
    const cur = d.configs.find((c) => c.projectId === projectId && c.key === key);
    if ((cur?.version ?? 0) !== expectedVersion) throw new Error("conflito_versao");
    const next: PConfig = { projectId, key, value, version: expectedVersion + 1, updatedAt: now(), updatedBy: a.name };
    d.configs = [...d.configs.filter((c) => !(c.projectId === projectId && c.key === key)), next];
    d.history.unshift({ projectId, key, version: next.version, value, at: next.updatedAt, by: a.name });
    d.history = d.history.slice(0, 500);
    return next;
  });
  const { data, error } = await adminClient().schema("projetos").rpc("save_config", { p_project: projectId, p_key: key, p_value: value, p_expected: expectedVersion, p_by: a.name });
  if (error) throw error;
  return data as PConfig;
}

export async function saveDeploySnapshot(snap: PDeploySnapshot) {
  if (isLocal()) return withLocal((d) => {
    d.deploys = [...d.deploys.filter((x) => x.projectId !== snap.projectId), snap];
  });
  const { error } = await db().from("deploy_snapshots").upsert({ project_id: snap.projectId, at: snap.at, source: snap.source, deployments: snap.deployments, env: snap.env });
  if (error) throw error;
}
