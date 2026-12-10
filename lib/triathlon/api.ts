// API de integração do BORA Triathlon 70.3 (Audacia, CRM, n8n). Só leitura.
// Mesma chave do OS (bos_…, MCP → Conexões): o banco confere chave, validade, IP, membro ativo e permissões (mcp.describe).
// Cada chamada entra em mcp.calls (MCP → Chamadas), com limite de 60 por minuto por chave.
// Contato completo (e-mail e WhatsApp) só com a permissão "tri.leads.pii" na chave e em quem a criou.
import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { describe, hashToken } from "@/lib/mcp/gateway";
import { snapshot } from "./store";
import { maskEmail } from "./metrics";
import { CHANNEL_LABEL, PIPELINE, PROFILE_LABEL, STAGE_LABEL } from "./types";

export const TRI_TOOL = "exportar_candidatos_triathlon";
const PROJECT = "bora-triathlon-70-3-brasilia";
const CAMPAIGN = "tri-brasilia-2027";

type Fail = { ok: false; status: number; code: string; message: string };
type Auth = { ok: true; cid: string; pii: boolean };

async function logCall(cid: string | null, status: "ok" | "denied" | "error", extra: { args?: Record<string, unknown>; error?: string; rows?: number; ms?: number; ip: string | null }) {
  try {
    await adminClient().schema("mcp").from("calls").insert({
      connection_id: cid,
      tool: TRI_TOOL,
      args: extra.args ?? {},
      status,
      error: extra.error ?? null,
      rows: extra.rows ?? null,
      duration_ms: extra.ms ?? null,
      ip: extra.ip,
    });
  } catch {
    /* o registro fora do ar não derruba a resposta */
  }
}

/** Valida a chave pelo banco e descobre se ela pode ver o contato completo. */
export async function authTri(token: string, ip: string | null): Promise<Auth | Fail> {
  const d = await describe(hashToken(token), ip);
  if (!d) {
    await logCall(null, "denied", { error: "chave_invalida", ip });
    return { ok: false, status: 401, code: "chave_invalida", message: "Chave inválida, vencida ou revogada." };
  }
  const cid = String(d.connection);
  if (!d.tools.some((t) => t.name === TRI_TOOL)) {
    await logCall(cid, "denied", { error: "ferramenta_nao_liberada", ip });
    return { ok: false, status: 403, code: "ferramenta_nao_liberada", message: "Esta chave não foi criada para o Triathlon. Crie uma em OS → Triathlon → Integração." };
  }
  const sb = adminClient();
  const since = new Date(Date.now() - 60_000).toISOString();
  const { count } = await sb.schema("mcp").from("calls").select("id", { count: "exact", head: true }).eq("connection_id", cid).gt("at", since);
  if ((count ?? 0) >= 60) {
    await logCall(cid, "denied", { error: "limite_por_minuto", ip });
    return { ok: false, status: 429, code: "limite_por_minuto", message: "Limite de 60 chamadas por minuto. Espere e tente de novo." };
  }
  // Dado pessoal: a chave precisa ter a permissão e quem a criou também (como no banco).
  const { data: conn } = await sb.schema("mcp").from("connections").select("permissions,created_by").eq("id", cid).single();
  let pii = false;
  if (conn && (conn.permissions as string[] | null)?.includes("tri.leads.pii")) {
    const { data: roles } = await sb.schema("os").from("member_roles").select("role_id").eq("user_id", conn.created_by);
    const ids = (roles ?? []).map((r) => r.role_id);
    if (ids.length) {
      const { data: rp } = await sb.schema("os").from("role_permissions").select("permission_key").in("role_id", ids).eq("permission_key", "tri.leads.pii");
      pii = (rp ?? []).length > 0;
    }
  }
  return { ok: true, cid, pii };
}

const bool = (v: string | null) => (v === "true" ? true : v === "false" ? false : null);
function iso(v: string | null): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Lista de candidatos no formato da API (mesmo espírito da API de cadastros). */
export async function listCandidatos(q: URLSearchParams, pii: boolean) {
  const limit = Math.min(Math.max(Number(q.get("limite") ?? q.get("limit") ?? 50) || 50, 1), 100);
  const offset = Math.max(Number(q.get("pular") ?? q.get("offset") ?? 0) || 0, 0);
  const upd = iso(q.get("atualizado_desde") ?? q.get("updated_since"));
  const from = iso(q.get("criado_desde") ?? q.get("created_since"));
  const to = iso(q.get("criado_ate") ?? q.get("created_until"));
  const status = q.get("situacao") ?? q.get("status");
  const stage = q.get("etapa") ?? q.get("stage");
  const profile = q.get("perfil") ?? q.get("profile");
  const mkt = bool(q.get("marketing"));

  const sb = adminClient().schema("tri");
  const [snap, leadsX, cons] = await Promise.all([
    snapshot(),
    sb.from("leads").select("id,updated_at,utm_medium,utm_content,utm_term,landing_page"),
    sb.from("consents").select("lead_id,granted,created_at").eq("purpose", "marketing").order("created_at", { ascending: true }),
  ]);
  if (leadsX.error) throw leadsX.error;
  if (cons.error) throw cons.error;
  const extra = new Map((leadsX.data ?? []).map((l) => [String(l.id), l]));
  const marketing = new Map<string, boolean>();
  for (const c of cons.data ?? []) marketing.set(String(c.lead_id), !!c.granted); // o último vale

  const rows = snap.athletes
    .map((x) => {
      const e = extra.get(x.leadId);
      const updatedAt = (e?.updated_at as string | null) ?? x.createdAt;
      const answers = Object.fromEntries(Object.entries(x.answers).filter(([k]) => !["fullName", "email", "phone", "cpf"].includes(k)));
      return {
        id: x.leadId,
        athlete_id: x.athleteId,
        project: PROJECT,
        campaign: CAMPAIGN,
        full_name: x.name,
        first_name: x.name.trim().split(/\s+/)[0] ?? "",
        email: pii ? x.email : maskEmail(x.email),
        whatsapp: pii && /^\d{10,11}$/.test(x.phone) ? `55${x.phone}` : null,
        city: x.city ?? x.answers.city ?? null,
        state: x.answers.state ?? null,
        marketing_consent: marketing.get(x.leadId) ?? false,
        profile: x.profile ? { code: x.profile, label: PROFILE_LABEL[x.profile] ?? x.profile } : null,
        stage: { id: x.stage, label: STAGE_LABEL[x.stage] ?? x.stage },
        status: { id: x.commercialStatus, label: PIPELINE.find((p) => p.id === x.commercialStatus)?.label ?? x.commercialStatus },
        lost_reason: x.lostReason,
        owner: x.ownerName,
        next_action: x.nextActionAt ? { at: x.nextActionAt, what: x.nextAction } : null,
        last_contact_at: x.lastTouchAt,
        notes_count: x.notesCount,
        contact_requested_at: x.contactRequestedAt,
        assessment_completed_at: x.completedAt,
        has_password: x.hasPassword,
        last_login_at: x.lastLoginAt,
        signals: { registered_without_coach: x.registeredWithoutCoach, beginner: x.beginner, experienced: x.experienced, needs_bike: x.needsBike },
        source: {
          channel: x.channel,
          channel_label: CHANNEL_LABEL[x.channel] ?? x.channel,
          via_coach: x.viaCoach,
          coupon: x.coupon,
          utm: { source: x.utmSource, medium: (e?.utm_medium as string | null) ?? null, campaign: x.utmCampaign, content: (e?.utm_content as string | null) ?? null, term: (e?.utm_term as string | null) ?? null },
          landing_page: (e?.landing_page as string | null) ?? null,
        },
        answers,
        created_at: x.createdAt,
        updated_at: updatedAt,
      };
    })
    .filter((r) => !upd || r.updated_at >= upd)
    .filter((r) => !from || r.created_at >= from)
    .filter((r) => !to || r.created_at < to)
    .filter((r) => !status || r.status.id === status)
    .filter((r) => !stage || r.stage.id === stage)
    .filter((r) => !profile || r.profile?.code === profile)
    .filter((r) => mkt === null || r.marketing_consent === mkt)
    // Sync incremental: do mais antigo para o mais novo; lista comum: mais novos primeiro
    .sort((a, b) => (upd ? a.updated_at.localeCompare(b.updated_at) : b.created_at.localeCompare(a.created_at)) || a.id.localeCompare(b.id));

  const page = rows.slice(offset, offset + limit);
  const next = offset + page.length < rows.length ? offset + page.length : null;
  return {
    data: page,
    meta: { total: rows.length, limit, offset, has_more: next !== null, next_offset: next, pii, generated_at: new Date().toISOString() },
    filters: { limite: limit, pular: offset, atualizado_desde: upd, criado_desde: from, criado_ate: to, situacao: status, etapa: stage, perfil: profile, marketing: mkt },
  };
}

export { logCall };
