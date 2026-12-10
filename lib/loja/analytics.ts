// Analytics próprio da BORA Store (loja.events, nomes no padrão GA4). Lê o período em páginas de 1000 linhas e agrega em memória.
import "server-only";
import { lojaMode, sb } from "./store";

const TZ = "America/Sao_Paulo";
const dayKey = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(iso));
const hourKey = (iso: string) => `${dayKey(iso)}T${new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hour12: false }).format(new Date(iso)).replace("24", "00")}`;

type Ev = {
  at: string; name: string; visitor_id: string | null; session_id: string | null; path: string | null; title: string | null; referrer: string | null;
  utm_source: string | null; utm_medium: string | null; device: string | null; browser: string | null; os: string | null;
  country: string | null; region: string | null; city: string | null;
};
type PropEv = { at: string; name: string; session_id: string | null; visitor_id: string | null; path: string | null; browser: string | null; props: Record<string, unknown> | null };

const BASE = "id,at,name,visitor_id,session_id,path,title,referrer,utm_source,utm_medium,device,browser,os,country,region,city";
const VITALS = ["lcp", "cls", "inp", "fcp", "ttfb"] as const;
const ERRORS = ["js_error", "error", "exception"];
const PROP_EVENTS = ["purchase", "user_engagement", "web_vitals", "web_vital", ...VITALS, ...VITALS.map((v) => v.toUpperCase()), ...ERRORS];
/** Teto de linhas lidas por consulta. Acima disso, o painel avisa que os números são parciais. */
const MAX_ROWS = 200_000;
const PARALLEL = 6;

async function count(from: string, to: string, names?: string[]) {
  let q = sb().from("events").select("id", { count: "exact", head: true }).gte("at", from).lte("at", to);
  if (names) q = q.in("name", names);
  const { count: n, error } = await q;
  if (error) throw new Error(error.message);
  return n ?? 0;
}

/** Busca as páginas em paralelo (lotes de 6), ordenadas por id = ordem de chegada. */
async function fetchAll<T>(cols: string, from: string, to: string, total: number, names?: string[]): Promise<T[]> {
  const pages = Math.ceil(Math.min(total, MAX_ROWS) / 1000);
  const out: T[][] = new Array(pages);
  for (let i = 0; i < pages; i += PARALLEL) {
    await Promise.all(
      Array.from({ length: Math.min(PARALLEL, pages - i) }, async (_, k) => {
        const p = i + k;
        let q = sb().from("events").select(cols).gte("at", from).lte("at", to).order("id", { ascending: true }).range(p * 1000, p * 1000 + 999);
        if (names) q = q.in("name", names);
        const { data, error } = await q;
        if (error) throw new Error(error.message);
        out[p] = (data ?? []) as T[];
      }),
    );
  }
  return out.flat();
}

export type Row = { key: string; label: string; sessions: number; extra?: number; extra2?: number };
export type Vital = { name: string; p75: number | null; samples: number; rating: "good" | "ni" | "poor" | null };
export type JsError = { at: string; message: string; path: string; browser: string };
export type Analytics = {
  rows: number; truncated: boolean;
  visitors: number; sessions: number; pageViews: number; pagesPerSession: number | null; engagementSec: number | null; engagementSource: "user_engagement" | "duracao" | null;
  conversion: number | null; purchases: number; revenueCents: number; ticketCents: number | null;
  series: { at: string; visitors: number; sessions: number }[];
  funnel: { id: string; label: string; sessions: number; fromPrev: number | null; fromFirst: number | null }[];
  pages: { path: string; title: string; views: number; sessions: number }[];
  sources: Row[]; devices: Row[]; browsers: Row[]; systems: Row[]; regions: Row[]; cities: Row[];
  events: { name: string; count: number; sessions: number }[];
  vitals: Vital[]; errors: JsError[];
  now: { sessions: number; visitors: number; pages: { path: string; sessions: number }[] };
};

const FUNNEL = [
  { id: "view_item", label: "Viu produto" },
  { id: "add_to_cart", label: "Pôs na sacola" },
  { id: "begin_checkout", label: "Iniciou checkout" },
  { id: "add_payment_info", label: "Escolheu pagamento" },
  { id: "purchase", label: "Comprou" },
];

const num = (v: unknown) => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
function p75(values: number[]) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(0.75 * s.length) - 1)];
}
const LIMITS: Record<string, [number, number]> = { lcp: [2500, 4000], cls: [0.1, 0.25], inp: [200, 500], fcp: [1800, 3000], ttfb: [800, 1800] };
const rating = (name: string, v: number | null): Vital["rating"] => {
  const l = LIMITS[name];
  if (v == null || !l) return null;
  return v <= l[0] ? "good" : v <= l[1] ? "ni" : "poor";
};

function host(ref: string | null) {
  if (!ref) return "";
  try {
    return new URL(ref).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}
const ownHost = () => host(process.env.LOJA_PUBLIC_URL ?? "");

function top(map: Map<string, { sessions: Set<string>; extra?: number; extra2?: number }>, limit = 10, label?: (k: string) => string): Row[] {
  return [...map.entries()]
    .map(([key, v]) => ({ key, label: label ? label(key) : key, sessions: v.sessions.size, extra: v.extra, extra2: v.extra2 }))
    .sort((a, b) => b.sessions - a.sessions || a.label.localeCompare(b.label))
    .slice(0, limit);
}

export async function analytics(from: string, to: string, grain: "day" | "hour"): Promise<Analytics | null> {
  if (lojaMode() === "local") return null;
  const nowIso = new Date().toISOString();
  const fiveAgo = new Date(Date.now() - 5 * 60_000).toISOString();
  const [total, propTotal, live] = await Promise.all([
    count(from, to),
    count(from, to, PROP_EVENTS),
    sb().from("events").select("session_id,visitor_id,path,at").gte("at", fiveAgo).lte("at", nowIso).order("at", { ascending: false }).limit(5000),
  ]);
  if (live.error) throw new Error(live.error.message);
  const [evs, pev] = await Promise.all([
    fetchAll<Ev>(BASE, from, to, total),
    fetchAll<PropEv>("id,at,name,session_id,visitor_id,path,browser,props", from, to, propTotal, PROP_EVENTS),
  ]);

  const sid = (e: { session_id: string | null; visitor_id: string | null }) => e.session_id || (e.visitor_id ? `v:${e.visitor_id}` : "");
  const visitors = new Set<string>();
  const sessions = new Map<string, { first: Ev; firstAt: number; lastAt: number }>();
  const byName = new Map<string, { count: number; sessions: Set<string> }>();
  const pages = new Map<string, { title: string; views: number; sessions: Set<string> }>();
  const buckets = new Map<string, { v: Set<string>; s: Set<string> }>();
  const key = grain === "hour" ? hourKey : dayKey;
  // Buckets vazios para o gráfico não pular dias/horas.
  const step = grain === "hour" ? 3600_000 : 86400_000;
  for (let t = new Date(from).getTime(); t <= new Date(to).getTime(); t += step) {
    const k = key(new Date(t).toISOString());
    if (!buckets.has(k)) buckets.set(k, { v: new Set(), s: new Set() });
  }

  let pageViews = 0;
  for (const e of evs) {
    const s = sid(e);
    const v = e.visitor_id || s;
    if (v) visitors.add(v);
    const t = new Date(e.at).getTime();
    if (s) {
      const cur = sessions.get(s);
      if (!cur) sessions.set(s, { first: e, firstAt: t, lastAt: t });
      else {
        if (t < cur.firstAt) { cur.first = e; cur.firstAt = t; }
        if (t > cur.lastAt) cur.lastAt = t;
      }
    }
    const n = byName.get(e.name) ?? { count: 0, sessions: new Set<string>() };
    n.count += 1;
    if (s) n.sessions.add(s);
    byName.set(e.name, n);
    if (e.name === "page_view") {
      pageViews += 1;
      const p = (e.path || "/").split("?")[0];
      const pg = pages.get(p) ?? { title: "", views: 0, sessions: new Set<string>() };
      pg.views += 1;
      if (e.title) pg.title = e.title;
      if (s) pg.sessions.add(s);
      pages.set(p, pg);
    }
    const b = buckets.get(key(e.at)) ?? { v: new Set<string>(), s: new Set<string>() };
    if (v) b.v.add(v);
    if (s) b.s.add(s);
    buckets.set(key(e.at), b);
  }

  // Compras (sem repetir transaction_id), engajamento, web vitals e erros.
  const tx = new Set<string>();
  const buyers = new Set<string>();
  let revenue = 0;
  let purchases = 0;
  let engagedMs = 0;
  let engagedEvents = 0;
  const vitals = new Map<string, number[]>();
  const errors: JsError[] = [];
  const purchaseBySession = new Map<string, number>();
  for (const e of pev) {
    const p = (e.props ?? {}) as Record<string, unknown>;
    const s = sid(e);
    const nm = e.name.toLowerCase();
    if (nm === "purchase") {
      const id = String(p.transaction_id ?? "") || `${s}:${e.at}`;
      if (tx.has(id)) continue;
      tx.add(id);
      purchases += 1;
      if (s) buyers.add(s);
      const cents = Math.round((num(p.value) ?? 0) * 100);
      revenue += cents;
      if (s) purchaseBySession.set(s, (purchaseBySession.get(s) ?? 0) + cents);
    } else if (nm === "user_engagement") {
      const ms = num(p.engagement_time_msec) ?? num(p.engagement_ms) ?? num(p.msec) ?? num(p.ms) ?? num(p.duration_ms);
      if (ms != null && ms >= 0 && ms < 6 * 3600_000) { engagedMs += ms; engagedEvents += 1; }
    } else if (ERRORS.includes(nm)) {
      errors.push({ at: e.at, message: String(p.message ?? p.error ?? p.msg ?? "Erro sem mensagem").slice(0, 300), path: e.path ?? "", browser: e.browser ?? "" });
    } else {
      const metric = nm === "web_vitals" || nm === "web_vital" ? String(p.name ?? p.metric ?? "").toLowerCase() : nm;
      if (!(VITALS as readonly string[]).includes(metric)) continue;
      const v = num(p.value);
      if (v == null || v < 0) continue;
      vitals.set(metric, [...(vitals.get(metric) ?? []), v]);
    }
  }

  // Funil fechado: a sessão conta na etapa se fez esta e todas as anteriores (em qualquer ordem).
  const stepSets = FUNNEL.map((f) => (f.id === "purchase" ? new Set([...buyers, ...(byName.get("purchase")?.sessions ?? [])]) : byName.get(f.id)?.sessions ?? new Set<string>()));
  const funnel: Analytics["funnel"] = [];
  let carry: Set<string> = stepSets[0];
  FUNNEL.forEach((f, i) => {
    if (i > 0) {
      const prev = carry;
      carry = new Set([...stepSets[i]].filter((x) => prev.has(x)));
    }
    funnel.push({ id: f.id, label: f.label, sessions: carry.size, fromPrev: null, fromFirst: null });
  });
  funnel.forEach((f, i) => {
    f.fromPrev = i === 0 ? null : funnel[i - 1].sessions ? (f.sessions / funnel[i - 1].sessions) * 100 : null;
    f.fromFirst = i === 0 ? null : funnel[0].sessions ? (f.sessions / funnel[0].sessions) * 100 : null;
  });

  // Por sessão (primeiro evento): origem, aparelho, navegador, sistema e lugar.
  const own = ownHost();
  const group = () => new Map<string, { sessions: Set<string>; extra?: number; extra2?: number }>();
  const src = group(), dev = group(), br = group(), so = group(), reg = group(), cit = group();
  const add = (m: ReturnType<typeof group>, k: string, s: string, buy?: number) => {
    const r = m.get(k) ?? { sessions: new Set<string>(), extra: 0, extra2: 0 };
    r.sessions.add(s);
    if (buy != null) { r.extra = (r.extra ?? 0) + 1; r.extra2 = (r.extra2 ?? 0) + buy; }
    m.set(k, r);
  };
  let durMs = 0;
  for (const [s, { first: e, firstAt, lastAt }] of sessions) {
    durMs += lastAt - firstAt;
    const buy = purchaseBySession.get(s);
    const h = host(e.referrer);
    const origin = e.utm_source || e.utm_medium ? [e.utm_source, e.utm_medium].filter(Boolean).join(" / ") : h && h !== own ? h : "direto";
    add(src, origin, s, buy);
    add(dev, e.device || "desconhecido", s);
    add(br, e.browser || "desconhecido", s);
    add(so, e.os || "desconhecido", s);
    if (e.region) add(reg, [e.region, e.country && e.country !== "BR" ? e.country : ""].filter(Boolean).join(" · "), s);
    if (e.city) add(cit, [e.city, e.region].filter(Boolean).join(" / "), s);
  }

  const S = sessions.size;
  const liveRows = live.data ?? [];
  const liveSessions = new Set(liveRows.map((r) => r.session_id || r.visitor_id).filter(Boolean) as string[]);
  const livePages = new Map<string, Set<string>>();
  const seen = new Set<string>();
  for (const r of liveRows) {
    const s = (r.session_id || r.visitor_id) as string | null;
    if (!s || seen.has(s)) continue; // página mais recente de cada sessão
    seen.add(s);
    const p = String(r.path || "/").split("?")[0];
    livePages.set(p, (livePages.get(p) ?? new Set()).add(s));
  }

  return {
    rows: evs.length,
    truncated: total > MAX_ROWS || propTotal > MAX_ROWS,
    visitors: visitors.size,
    sessions: S,
    pageViews,
    pagesPerSession: S ? pageViews / S : null,
    engagementSec: engagedEvents ? engagedMs / 1000 / Math.max(1, S) : S ? durMs / 1000 / S : null,
    engagementSource: engagedEvents ? "user_engagement" : S ? "duracao" : null,
    conversion: S ? (stepSets[4].size / S) * 100 : null,
    purchases,
    revenueCents: revenue,
    ticketCents: purchases ? Math.round(revenue / purchases) : null,
    series: [...buckets.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([at, b]) => ({ at, visitors: b.v.size, sessions: b.s.size })),
    funnel,
    pages: [...pages.entries()].map(([path, p]) => ({ path, title: p.title, views: p.views, sessions: p.sessions.size })).sort((a, b) => b.views - a.views).slice(0, 12),
    sources: top(src, 12),
    devices: top(dev, 6),
    browsers: top(br, 6),
    systems: top(so, 6),
    regions: top(reg, 10),
    cities: top(cit, 10),
    events: [...byName.entries()].map(([name, v]) => ({ name, count: v.count, sessions: v.sessions.size })).sort((a, b) => b.count - a.count),
    vitals: ["lcp", "cls", "inp", "fcp", "ttfb"].map((n) => {
      const v = p75(vitals.get(n) ?? []);
      return { name: n, p75: v, samples: vitals.get(n)?.length ?? 0, rating: rating(n, v) };
    }).filter((v) => v.samples > 0 || ["lcp", "cls", "inp"].includes(v.name)),
    errors: errors.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 20),
    now: {
      sessions: liveSessions.size,
      visitors: new Set(liveRows.map((r) => r.visitor_id).filter(Boolean)).size,
      pages: [...livePages.entries()].map(([path, s]) => ({ path, sessions: s.size })).sort((a, b) => b.sessions - a.sessions).slice(0, 6),
    },
  };
}
