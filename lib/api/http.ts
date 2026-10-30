import "server-only";
import { hashToken, rest } from "@/lib/mcp/gateway";

export const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, OPTIONS",
  "access-control-allow-headers": "Authorization, Content-Type",
  "access-control-max-age": "86400",
  "cache-control": "no-store",
};

export function json(status: number, body: unknown, extra?: Record<string, string>) {
  const headers: Record<string, string> = { ...CORS, "content-type": "application/json; charset=utf-8", ...extra };
  if (status === 401) headers["www-authenticate"] = 'Bearer realm="BORA OS API"';
  return Response.json(body, { status, headers });
}

export function options() {
  return new Response(null, { status: 204, headers: CORS });
}

export function bearer(req: Request) {
  const a = req.headers.get("authorization") ?? "";
  if (!a.startsWith("Bearer ")) return null;
  const t = a.slice(7).trim();
  return /^bos_[A-Za-z0-9_-]{20,}$/.test(t) ? t : null;
}

export function clientIp(req: Request) {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || null;
}

const INT = new Set(["limit", "limite", "offset", "pular"]);

export function queryOf(req: Request): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  for (const [k, v] of new URL(req.url).searchParams.entries()) {
    if (!v) continue;
    if (v === "true") o[k] = true;
    else if (v === "false") o[k] = false;
    else if (INT.has(k) && /^\d+$/.test(v)) o[k] = Number(v);
    else o[k] = v;
  }
  return o;
}

export async function gateway(req: Request, path: string, q: Record<string, unknown> = {}) {
  const token = bearer(req);
  if (!token) return json(401, { ok: false, error: { code: "chave_ausente", message: "Envie Authorization: Bearer bos_…" } });
  if (!process.env.MCP_DATABASE_URL) return json(503, { ok: false, error: { code: "indisponivel", message: "A API não está configurada neste ambiente." } });
  try {
    const r = await rest(hashToken(token), req.method, path, q, clientIp(req));
    return json(r.status, r.body);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (/mcp\.rest|does not exist|42883/i.test(msg)) {
      return json(503, {
        ok: false,
        error: {
          code: "nao_aplicada",
          message: "A API de cadastros ainda não está ligada neste banco. Aplique a migration 0020_api_cadastros.sql no SQL Editor.",
        },
      });
    }
    console.error("[api/v1]", e);
    return json(500, { ok: false, error: { code: "interno", message: "Falha ao consultar. Tente de novo." } });
  }
}
