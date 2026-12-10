// Filtros do painel da Loja. Vivem na URL (dá para compartilhar o link) e valem para os cartões, gráficos e mapa.
// p = atalho de período · de/ate = intervalo personalizado (AAAA-MM-DD) · dia = dias da semana (0 = domingo)
// h = faixa de hora "8-18" · uf, cidade = local · pg = pix|card · prod = produto · cupom = código ("-" = sem cupom).
import { normPlace, placeOf } from "./geo";
import type { LOrder } from "./types";

const TZ = "America/Sao_Paulo";
const OFFSET = "-03:00"; // Brasília (sem horário de verão desde 2019)

export const PRESETS = [
  { id: "hoje", label: "Hoje" },
  { id: "ontem", label: "Ontem" },
  { id: "7d", label: "7 dias" },
  { id: "30d", label: "30 dias" },
  { id: "90d", label: "90 dias" },
  { id: "mes", label: "Este mês" },
  { id: "mes-passado", label: "Mês passado" },
  { id: "custom", label: "Personalizado" },
] as const;
export type PresetId = (typeof PRESETS)[number]["id"];

export const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;

export type PainelFilters = {
  preset: PresetId;
  de: string | null;
  ate: string | null;
  dias: number[];
  horaDe: number | null;
  horaAte: number | null;
  uf: string | null;
  cidade: string | null;
  pg: "pix" | "card" | null;
  prod: string | null;
  cupom: string | null;
};

export type Range = { from: string; to: string; label: string; grain: "hour" | "day" };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || null;

export type RawParams = Record<string, string | string[] | undefined>;

export function parseFilters(sp: RawParams): PainelFilters {
  const de = one(sp.de);
  const ate = one(sp.ate);
  const okDe = de && DATE.test(de) ? de : null;
  const okAte = ate && DATE.test(ate) ? ate : null;
  const p = one(sp.p);
  let preset: PresetId = (PRESETS.find((x) => x.id === p)?.id ?? "30d") as PresetId;
  if (okDe || okAte) preset = "custom";
  else if (preset === "custom") preset = "30d";
  const dias = [...new Set((one(sp.dia) ?? "").split(",").filter((x) => /^\d$/.test(x)).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort();
  const hm = /^(\d{1,2})-(\d{1,2})$/.exec(one(sp.h) ?? "");
  const h1 = hm ? Math.min(23, Number(hm[1])) : null;
  const h2 = hm ? Math.min(23, Number(hm[2])) : null;
  const pg = one(sp.pg);
  const uf = one(sp.uf)?.toUpperCase().slice(0, 2) ?? null;
  return {
    preset, de: okDe, ate: okAte, dias: dias.length === 7 ? [] : dias,
    horaDe: h1, horaAte: h2,
    uf: uf && /^[A-Z]{2}$/.test(uf) ? uf : null,
    cidade: one(sp.cidade)?.slice(0, 80) ?? null,
    pg: pg === "pix" || pg === "card" ? pg : null,
    prod: one(sp.prod)?.slice(0, 80) ?? null,
    cupom: one(sp.cupom)?.slice(0, 40) ?? null,
  };
}

const dayStr = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
const startOf = (ymd: string) => new Date(`${ymd}T00:00:00${OFFSET}`);
const endOf = (ymd: string) => new Date(`${ymd}T23:59:59.999${OFFSET}`);
const addDays = (ymd: string, n: number) => dayStr(new Date(startOf(ymd).getTime() + n * 86400_000 + 3600_000));
const fmt = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${ymd.slice(0, 4)}`;

/** Início e fim do período (fuso de Brasília). O período anterior, do mesmo tamanho, sai de metrics.kpis. */
export function rangeOf(f: PainelFilters, now = new Date()): Range {
  const today = dayStr(now);
  let from: Date;
  let to: Date = now;
  let label: string;
  switch (f.preset) {
    case "hoje": from = startOf(today); label = "Hoje"; break;
    case "ontem": { const y = addDays(today, -1); from = startOf(y); to = endOf(y); label = "Ontem"; break; }
    case "7d": from = new Date(now.getTime() - 7 * 86400_000); label = "Últimos 7 dias"; break;
    case "90d": from = new Date(now.getTime() - 90 * 86400_000); label = "Últimos 90 dias"; break;
    case "mes": from = startOf(`${today.slice(0, 7)}-01`); label = "Este mês"; break;
    case "mes-passado": {
      const first = `${today.slice(0, 7)}-01`;
      const lastPrev = addDays(first, -1);
      from = startOf(`${lastPrev.slice(0, 7)}-01`); to = endOf(lastPrev); label = "Mês passado"; break;
    }
    case "custom": {
      let a = f.de ?? f.ate ?? today;
      let b = f.ate ?? f.de ?? today;
      if (a > b) [a, b] = [b, a];
      from = startOf(a); to = endOf(b);
      label = a === b ? fmt(a) : `${fmt(a)} a ${fmt(b)}`;
      break;
    }
    default: from = new Date(now.getTime() - 30 * 86400_000); label = "Últimos 30 dias";
  }
  const span = to.getTime() - from.getTime();
  return { from: from.toISOString(), to: to.toISOString(), label, grain: span <= 2 * 86400_000 ? "hour" : "day" };
}

const hourOf = (iso: string) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hour12: false }).format(new Date(iso))) % 24;
const dowOf = (iso: string) => new Date(`${dayStr(new Date(iso))}T12:00:00Z`).getUTCDay();

/** Data que vale para dia da semana e hora: o pagamento, ou a criação se ainda não pagou. */
const refTime = (o: LOrder) => o.paidAt ?? o.createdAt;

/** Filtros que não são de data (dia da semana, hora, local, pagamento, produto e cupom). A data cada número aplica do seu jeito. */
export function matchesFilters(o: LOrder, f: PainelFilters) {
  if (f.pg && o.paymentMethod !== f.pg) return false;
  if (f.prod && !o.items.some((i) => i.productId === f.prod)) return false;
  if (f.cupom) {
    if (f.cupom === "-") { if (o.couponCode) return false; }
    else if ((o.couponCode ?? "").toUpperCase() !== f.cupom.toUpperCase()) return false;
  }
  if (f.dias.length && !f.dias.includes(dowOf(refTime(o)))) return false;
  if (f.horaDe != null && f.horaAte != null) {
    const h = hourOf(refTime(o));
    const ok = f.horaDe <= f.horaAte ? h >= f.horaDe && h <= f.horaAte : h >= f.horaDe || h <= f.horaAte; // 22-3 atravessa a meia-noite
    if (!ok) return false;
  }
  if (f.uf || f.cidade) {
    const pl = placeOf(o.geo);
    if (f.uf && pl.uf !== f.uf) return false;
    if (f.cidade && normPlace(pl.city) !== normPlace(f.cidade)) return false;
  }
  return true;
}

/** Quantos filtros (além da data) estão ligados. */
export const activeCount = (f: PainelFilters) =>
  [f.dias.length > 0, f.horaDe != null, !!f.uf, !!f.cidade, !!f.pg, !!f.prod, !!f.cupom].filter(Boolean).length;

/** Período da lista de pedidos: só existe quando ?p= ou ?de=/?ate= vêm na URL (sem eles, todo o período). */
export function orderDateRange(sp: RawParams, now = new Date()): Range | null {
  const has = one(sp.p) || one(sp.de) || one(sp.ate);
  if (!has) return null;
  return rangeOf(parseFilters(sp), now);
}
/** O pedido foi criado dentro do período? */
export const inRange = (iso: string, r: Range | null) => !r || (iso >= r.from && iso <= r.to);
