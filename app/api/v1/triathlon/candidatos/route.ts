// GET /api/v1/triathlon/candidatos — candidatos do BORA Triathlon 70.3 para outro sistema (Audacia, CRM, n8n).
// Autentica com a chave do OS (Authorization: Bearer bos_…). Só leitura; cada chamada fica em MCP → Chamadas.
import { bearer, clientIp, json, options } from "@/lib/api/http";
import { authTri, listCandidatos, logCall } from "@/lib/triathlon/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS() {
  return options();
}

export async function GET(req: Request) {
  const token = bearer(req);
  if (!token) return json(401, { ok: false, error: { code: "chave_ausente", message: "Envie Authorization: Bearer bos_…" } });
  if (!process.env.MCP_DATABASE_URL) return json(503, { ok: false, error: { code: "indisponivel", message: "A API não está configurada neste ambiente." } });
  const ip = clientIp(req);
  const started = Date.now();
  let cid: string | null = null;
  try {
    const a = await authTri(token, ip);
    if (!a.ok) return json(a.status, { ok: false, error: { code: a.code, message: a.message } });
    cid = a.cid;
    const r = await listCandidatos(new URL(req.url).searchParams, a.pii);
    await logCall(cid, "ok", { args: r.filters, rows: r.data.length, ms: Date.now() - started, ip });
    return json(200, { ok: true, data: r.data, meta: r.meta });
  } catch (e) {
    console.error("[api/v1/triathlon]", e);
    await logCall(cid, "error", { error: e instanceof Error ? e.message.slice(0, 200) : "erro", ms: Date.now() - started, ip });
    return json(500, { ok: false, error: { code: "interno", message: "Falha ao consultar. Tente de novo." } });
  }
}
