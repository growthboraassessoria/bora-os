// Modo local: mostra no OS as fotos da loja de teste (public/img da pasta LOJA_LOCAL_DIR), que não têm https.
// Com banco (produção) não responde: lá as fotos vêm do Storage ou de LOJA_PUBLIC_URL.
import { actionAuth } from "@/lib/auth";
import { readLocalPhoto } from "@/lib/loja/catalog";

export const runtime = "nodejs";

export async function GET(req: Request) {
  try {
    await actionAuth("loja.dashboard.read");
  } catch {
    return new Response(null, { status: 403 });
  }
  const u = new URL(req.url).searchParams.get("u") ?? "";
  const f = await readLocalPhoto(u);
  if (!f) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(f.buf), { headers: { "content-type": f.type, "cache-control": "private, max-age=300", "x-content-type-options": "nosniff" } });
}
