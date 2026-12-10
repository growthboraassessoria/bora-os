// Envio de fotos dos produtos e coleções (Loja → Produtos). Rota e não server action porque a foto passa de 1 MB.
// POST multipart (campo "file") ou JSON { url } para trazer uma foto de um endereço https (a foto é copiada para o Storage).
// Exige loja.catalog.manage, só aceita imagem de verdade (confere os bytes) até 5 MB e registra na auditoria.
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { actionAuth } from "@/lib/auth";
import { message } from "@/lib/errors";
import { MAX_IMAGE_BYTES, storeImage } from "@/lib/loja/catalog";
import { audit } from "@/lib/loja/kit";

export const runtime = "nodejs";

const bad = (error: string, status = 400) => Response.json({ ok: false, error }, { status });
/** Erro com mensagem pronta para a pessoa. */
class Msg extends Error {}

/** Endereço interno (rede local, loopback, metadados da nuvem): nunca buscar. */
function privateIp(ip: string) {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v.startsWith("::ffff:")) return privateIp(v.slice(7));
    return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80");
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

async function fetchImage(raw: string): Promise<{ buf: Uint8Array; name: string }> {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Msg("Endereço inválido.");
  }
  if (u.protocol !== "https:" || u.username || u.password) throw new Msg("Use um endereço que comece com https://.");
  const ips = await lookup(u.hostname, { all: true }).catch(() => []);
  if (!ips.length || ips.some((x) => privateIp(x.address))) throw new Msg("Esse endereço não pode ser usado.");
  const res = await fetch(u, { redirect: "error", signal: AbortSignal.timeout(10_000), headers: { accept: "image/*" } }).catch(() => null);
  if (!res?.ok || !res.body) throw new Msg("Não deu para baixar a imagem desse endereço.");
  if (Number(res.headers.get("content-length") ?? 0) > MAX_IMAGE_BYTES) throw new Msg("Imagem acima de 5 MB.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_IMAGE_BYTES) {
      await reader.cancel();
      throw new Msg("Imagem acima de 5 MB.");
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    buf.set(c, at);
    at += c.byteLength;
  }
  return { buf, name: u.pathname.split("/").pop() || "foto" };
}

export async function POST(req: Request) {
  // Só do próprio OS (o cookie de sessão já é SameSite=Lax; isto fecha o resto).
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host || new URL(origin).host !== host) return bad("Origem não permitida.", 403);
  let a;
  try {
    a = await actionAuth("loja.catalog.manage");
  } catch (e) {
    return bad(message(e), 403);
  }
  try {
    let buf: Uint8Array;
    let name: string;
    let from: string | null = null;
    if ((req.headers.get("content-type") ?? "").includes("application/json")) {
      const body = (await req.json().catch(() => ({}))) as { url?: string };
      from = String(body.url ?? "").trim().slice(0, 600);
      ({ buf, name } = await fetchImage(from));
    } else {
      const form = await req.formData();
      const f = form.get("file");
      if (!(f instanceof File)) return bad("Escolha uma imagem.");
      if (f.size > MAX_IMAGE_BYTES) return bad("Imagem acima de 5 MB. Reduza e tente de novo.");
      buf = new Uint8Array(await f.arrayBuffer());
      name = f.name;
    }
    const r = await storeImage(buf, name);
    await audit(a, "loja.image.upload", "storage.objects", r.path, { bytes: buf.byteLength, ...(from ? { from: new URL(from).host } : {}) });
    return Response.json({ ok: true, url: r.url });
  } catch (e) {
    const raw = e instanceof Error ? e.message : String(e);
    if (/foto_tipo/.test(raw)) return bad("Envie uma imagem JPG, PNG, WebP, AVIF ou GIF.");
    if (/foto_grande/.test(raw)) return bad("Imagem acima de 5 MB. Reduza e tente de novo.");
    if (/sem_bucket/.test(raw)) return bad("Falta o bucket loja-produtos no Storage (migration 0032).");
    if (e instanceof Msg) return bad(raw);
    return bad("Não deu para guardar a foto. Tente de novo.", 500);
  }
}
