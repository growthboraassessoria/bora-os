// Carrinhos abandonados: leitura e marcação em loja.checkouts (service_role; quem chama já conferiu a permissão).
import "server-only";
import { checkoutFromRow, type LCheckout } from "./carts";
import { lojaMode, sb } from "./store";

const COLS = "id,token,visitor_id,email,phone,name,cpf,lines,item_count,subtotal_cents,total_cents,coupon_code,step,payment_method,order_id,completed_at,recovered_at,contacted_at,contacted_by,utm,created_at,updated_at";

/** Checkouts com atividade desde `since` (null = todos), mais recentes primeiro. Busca em páginas de 1000. */
export async function listCheckouts(since: string | null, max = 20_000): Promise<LCheckout[]> {
  if (lojaMode() === "local") return [];
  const out: LCheckout[] = [];
  for (let from = 0; from < max; from += 1000) {
    let q = sb().from("checkouts").select(COLS).order("updated_at", { ascending: false }).range(from, from + 999);
    if (since) q = q.gte("updated_at", since);
    const { data, error } = await q;
    if (error) throw new Error(error.message);
    out.push(...(data ?? []).map((r) => checkoutFromRow(r as Record<string, unknown>)));
    if ((data ?? []).length < 1000) break;
  }
  return out;
}

export async function getCheckout(id: string): Promise<LCheckout | null> {
  if (lojaMode() === "local") return null;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await sb().from("checkouts").select(COLS).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? checkoutFromRow(data as Record<string, unknown>) : null;
}

export async function markContacted(id: string, by: string) {
  if (lojaMode() === "local") throw new Error("so_com_banco");
  const { data, error } = await sb().from("checkouts").update({ contacted_at: new Date().toISOString(), contacted_by: by }).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("nao_encontrado");
}

/** Resumo para o painel: abandonados nas últimas 24 h (parados há 30 min, sem pedido). */
export async function abandonedLast24h(): Promise<{ count: number; cents: number } | null> {
  if (lojaMode() === "local") return null;
  const now = Date.now();
  const { data, error } = await sb().from("checkouts").select("total_cents,subtotal_cents")
    .is("completed_at", null).is("order_id", null)
    .gte("updated_at", new Date(now - 86400_000).toISOString()).lt("updated_at", new Date(now - 30 * 60_000).toISOString())
    .limit(5000);
  if (error) throw new Error(error.message);
  return { count: (data ?? []).length, cents: (data ?? []).reduce((n, r) => n + (Number(r.total_cents) || Number(r.subtotal_cents) || 0), 0) };
}

/** Link que remonta a sacola na loja. Vazio quando LOJA_PUBLIC_URL não está configurada. */
export function recoveryUrl(token: string) {
  const base = (process.env.LOJA_PUBLIC_URL ?? "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\//.test(base)) return "";
  return `${base}/checkout?recuperar=${encodeURIComponent(token)}`;
}
