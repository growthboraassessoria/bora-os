import { CORS, json, options } from "@/lib/api/http";
import { OPENAPI_PATH } from "@/lib/api/openapi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BASE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://os.boraassessoria.com";

export function OPTIONS() {
  return options();
}

export function GET() {
  return json(200, {
    ok: true,
    name: "BORA OS API",
    version: "1.0",
    description: "Cadastros da campanha BORA, Vamos em Frente, para conectar CRM, mídia e automações.",
    docs: `${BASE}/builder/cadastros/api`,
    openapi: `${BASE}${OPENAPI_PATH}`,
    endpoints: {
      list: `${BASE}/api/v1/cadastros`,
      get: `${BASE}/api/v1/cadastros/{id}`,
    },
    auth: "Authorization: Bearer bos_… (chave criada em MCP → Conexões, com Exportar cadastros e Ver dados pessoais)",
  }, CORS);
}
