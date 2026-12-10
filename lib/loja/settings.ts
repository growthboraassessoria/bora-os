// Loja aberta ou fechada com senha (loja.settings, uma linha só). A senha nunca sai do servidor.
import "server-only";
import { randomBytes, scrypt as scryptCb, type ScryptOptions } from "node:crypto";
import { lojaMode, sb } from "./store";
import { normalizeRules, type PaymentRules } from "./payment-rules";

export type StoreSettings = {
  status: "open" | "password";
  hasPassword: boolean;
  passwordVersion: number;
  message: string;
  updatedAt: string | null;
  updatedBy: string | null;
};

const DEFAULT_MESSAGE = "A BORA Store abre em breve. Tem a senha? Entre abaixo.";

export async function getSettings(): Promise<StoreSettings | null> {
  if (lojaMode() === "local") return null;
  const { data, error } = await sb().from("settings").select("status,password_hash,password_version,password_message,updated_at,updated_by").eq("id", true).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return { status: "open", hasPassword: false, passwordVersion: 1, message: DEFAULT_MESSAGE, updatedAt: null, updatedBy: null };
  return {
    status: data.status === "password" ? "password" : "open",
    hasPassword: !!data.password_hash,
    passwordVersion: Number(data.password_version ?? 1),
    message: String(data.password_message ?? DEFAULT_MESSAGE),
    updatedAt: data.updated_at ? String(data.updated_at) : null,
    updatedBy: data.updated_by ? String(data.updated_by) : null,
  };
}

/** "scrypt$<salt hex>$<hash hex>", N=16384 r=8 p=1, 32 bytes, salt de 16 bytes. A loja confere no mesmo formato. */
export function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const opts: ScryptOptions = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
  return new Promise((res, rej) =>
    scryptCb(pw, salt, 32, opts, (err, key) => (err ? rej(err) : res(`scrypt$${salt.toString("hex")}$${key.toString("hex")}`))),
  );
}

async function ensureRow() {
  const { error } = await sb().from("settings").upsert({ id: true }, { onConflict: "id", ignoreDuplicates: true });
  if (error) throw new Error(error.message);
}

const stamp = (by: string) => ({ updated_at: new Date().toISOString(), updated_by: by });

export async function setStatus(status: "open" | "password", by: string) {
  if (lojaMode() === "local") throw new Error("so_com_banco");
  await ensureRow();
  if (status === "password") {
    const { data, error } = await sb().from("settings").select("password_hash").eq("id", true).single();
    if (error) throw new Error(error.message);
    if (!data?.password_hash) throw new Error("senha_obrigatoria");
  }
  const { error } = await sb().from("settings").update({ status, ...stamp(by) }).eq("id", true);
  if (error) throw new Error(error.message);
}

/** Grava o hash novo e sobe password_version (quem entrou com a senha antiga precisa digitar de novo). */
export async function setPassword(pw: string, by: string): Promise<number> {
  if (lojaMode() === "local") throw new Error("so_com_banco");
  if (typeof pw !== "string" || pw.length < 6) throw new Error("senha_curta");
  if (pw.length > 200) throw new Error("senha_curta");
  await ensureRow();
  const { data: cur, error: e1 } = await sb().from("settings").select("password_version").eq("id", true).single();
  if (e1) throw new Error(e1.message);
  const version = Number(cur?.password_version ?? 1);
  const password_hash = await hashPassword(pw);
  const { data, error } = await sb().from("settings")
    .update({ password_hash, password_version: version + 1, ...stamp(by) })
    .eq("id", true).eq("password_version", version).select("password_version");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("conflito_senha");
  return version + 1;
}

export async function setMessage(message: string, by: string) {
  if (lojaMode() === "local") throw new Error("so_com_banco");
  const m = (message ?? "").trim();
  if (m.length < 3 || m.length > 200) throw new Error("mensagem_invalida");
  await ensureRow();
  const { error } = await sb().from("settings").update({ password_message: m, ...stamp(by) }).eq("id", true);
  if (error) throw new Error(error.message);
}

// ---------- Regras de pagamento (Loja → Pagar.me) ----------
// Banco: loja.settings.payment (migration 0030). Modo local: settings.payment no .data/loja.json da loja de teste.
const fsp = () => import(/* turbopackIgnore: true */ "node:fs/promises") as Promise<typeof import("node:fs/promises")>;
const localFile = () => `${(process.env.LOJA_LOCAL_DIR ?? ".").replace(/\/+$/, "")}/.data/loja.json`;

export type PaymentRulesInfo = { rules: PaymentRules; saved: boolean; updatedAt: string | null; updatedBy: string | null };

export async function getPaymentRules(): Promise<PaymentRulesInfo> {
  if (lojaMode() === "local") {
    const raw = JSON.parse(await (await fsp()).readFile(localFile(), "utf8").catch(() => "{}"));
    const p = raw?.settings?.payment;
    return { rules: normalizeRules(p), saved: !!p, updatedAt: raw?.settings?.paymentUpdatedAt ?? null, updatedBy: raw?.settings?.paymentUpdatedBy ?? null };
  }
  const { data, error } = await sb().from("settings").select("payment,updated_at,updated_by").eq("id", true).maybeSingle();
  if (error) throw new Error(/payment/.test(error.message) ? "pagamento_coluna" : error.message);
  const p = data?.payment as Record<string, unknown> | undefined;
  const saved = !!p && Object.keys(p).length > 0;
  return { rules: normalizeRules(p), saved, updatedAt: saved && data?.updated_at ? String(data.updated_at) : null, updatedBy: saved && data?.updated_by ? String(data.updated_by) : null };
}

export async function setPaymentRules(input: unknown, by: string): Promise<PaymentRules> {
  const rules = normalizeRules(input);
  const i = (input ?? {}) as Record<string, unknown>;
  if (!rules.pixEnabled && !rules.cardEnabled) throw new Error("pagamento_nenhum");
  if (Array.isArray(i.brands) && !i.brands.length) throw new Error("pagamento_bandeira");
  if (lojaMode() === "local") {
    const fs = await fsp();
    const raw = JSON.parse(await fs.readFile(localFile(), "utf8").catch(() => "{}"));
    raw.settings = { ...(raw.settings ?? {}), payment: rules, paymentUpdatedAt: new Date().toISOString(), paymentUpdatedBy: by };
    await fs.writeFile(localFile(), JSON.stringify(raw, null, 2));
    return rules;
  }
  await ensureRow();
  const { error } = await sb().from("settings").update({ payment: rules, ...stamp(by) }).eq("id", true);
  if (error) throw new Error(/payment/.test(error.message) ? "pagamento_coluna" : error.message);
  return rules;
}

/** Estado da Pagar.me lido da própria loja (/api/pagamento/status): sem segredo, só o que está ligado. */
export type GatewayStatus = { gateway: "pagarme" | "simulado"; secretKey: boolean; publicKey: boolean; webhook: boolean; demo: boolean } | null;
export async function getGatewayStatus(): Promise<GatewayStatus> {
  const base = (process.env.LOJA_PUBLIC_URL ?? "").replace(/\/$/, "");
  if (!/^https?:\/\//.test(base)) return null;
  try {
    const r = await fetch(`${base}/api/pagamento/status`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (!r.ok) return null;
    const d = await r.json();
    return { gateway: d.gateway === "pagarme" ? "pagarme" : "simulado", secretKey: !!d.secretKey, publicKey: !!d.publicKey, webhook: !!d.webhook, demo: !!d.demo };
  } catch {
    return null;
  }
}
