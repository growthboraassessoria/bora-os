// Localização da compra (loja.orders.geo, migration 0039). Cópia do tipo de projetos/loja-bora/lib/geo.ts. Mudou lá, muda aqui.
// Fontes: ip (cidade aproximada pela rede), ip-analytics (pedidos antigos, pelo analytics), cep (cobrança do cartão), gps (com permissão).
// Serve para servidor e navegador.

export type GeoSource = "ip" | "ip-analytics" | "cep" | "gps";
export type GeoPoint = {
  source: GeoSource;
  at: string;
  country?: string | null;
  uf?: string | null;
  city?: string | null;
  district?: string | null;
  zip?: string | null;
  lat?: number | null;
  lng?: number | null;
  accuracy?: number | null;
};
export type OrderGeo = { ip?: GeoPoint | null; cep?: GeoPoint | null; gps?: GeoPoint | null };

export const GEO_SOURCE_LABEL: Record<GeoSource, string> = {
  gps: "GPS do celular",
  cep: "CEP de cobrança",
  ip: "Rede (IP)",
  "ip-analytics": "Rede (IP, pelo analytics)",
};

const okLL = (p?: GeoPoint | null): p is GeoPoint & { lat: number; lng: number } =>
  !!p && typeof p.lat === "number" && typeof p.lng === "number" && Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;

/** Lê o jsonb do banco com cuidado (campo vazio, formato antigo ou lixo viram nulo). */
export function parseGeo(v: unknown): OrderGeo | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const g = v as Record<string, unknown>;
  const pick = (k: "ip" | "cep" | "gps") => {
    const p = g[k];
    return p && typeof p === "object" && !Array.isArray(p) ? (p as GeoPoint) : null;
  };
  const out: OrderGeo = { ip: pick("ip"), cep: pick("cep"), gps: pick("gps") };
  return out.ip || out.cep || out.gps ? out : null;
}

/** Brasil? (sem país informado, conta como Brasil: CEP e GPS não trazem país). */
const isBR = (p?: GeoPoint | null) => !p?.country || p.country.toUpperCase() === "BR";

/**
 * Onde a compra foi, para agrupar por estado/cidade: o CEP manda (cidade exata), depois o IP.
 * O GPS não traz cidade: sem CEP, a cidade vem do IP.
 */
export function placeOf(geo: OrderGeo | null | undefined): { uf: string | null; city: string | null; district: string | null; country: string | null; source: GeoSource | null } {
  const c = geo?.cep;
  const i = geo?.ip;
  if (c?.uf || c?.city) return { uf: c.uf?.toUpperCase() ?? i?.uf?.toUpperCase() ?? null, city: c.city ?? null, district: c.district ?? null, country: "BR", source: "cep" };
  if (i && (i.uf || i.city)) {
    const br = isBR(i);
    return { uf: br ? i.uf?.toUpperCase() ?? null : null, city: i.city ?? null, district: null, country: i.country?.toUpperCase() ?? null, source: i.source };
  }
  if (geo?.gps) return { uf: null, city: null, district: null, country: null, source: "gps" };
  return { uf: null, city: null, district: null, country: null, source: null };
}

/** A fonte mais precisa que o pedido tem. */
export function bestSource(geo: OrderGeo | null | undefined): GeoSource | null {
  if (okLL(geo?.gps)) return "gps";
  if (geo?.cep) return "cep";
  if (geo?.ip) return geo.ip.source;
  return null;
}

/** Pontos com coordenada (GPS, CEP e IP), do mais preciso para o menos. */
export function pointsOf(geo: OrderGeo | null | undefined): { source: "gps" | "cep" | "ip"; lat: number; lng: number; accuracy: number | null }[] {
  const out: { source: "gps" | "cep" | "ip"; lat: number; lng: number; accuracy: number | null }[] = [];
  if (okLL(geo?.gps)) out.push({ source: "gps", lat: geo!.gps!.lat!, lng: geo!.gps!.lng!, accuracy: geo!.gps!.accuracy ?? null });
  if (okLL(geo?.cep)) out.push({ source: "cep", lat: geo!.cep!.lat!, lng: geo!.cep!.lng!, accuracy: null });
  if (okLL(geo?.ip)) out.push({ source: "ip", lat: geo!.ip!.lat!, lng: geo!.ip!.lng!, accuracy: null });
  return out;
}

/** Compara nomes de cidade sem acento e sem caixa ("São Paulo" = "sao paulo"). */
export const normPlace = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Só o primeiro nome (o mapa nunca mostra o nome completo). */
export const firstName = (name: string) => (name.trim().split(/\s+/)[0] ?? "").slice(0, 24);
