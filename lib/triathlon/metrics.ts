// Indicadores do módulo Triathlon. Funções puras sobre o snapshot.
import type { TAthlete, TEvent, TSnapshot } from "./types";
import { STAGES, STUDENT } from "./types";

const inRange = (iso: string, from: Date, to: Date) => {
  const t = new Date(iso).getTime();
  return t >= from.getTime() && t < to.getTime();
};

export function kpis(s: TSnapshot, from: Date, to: Date) {
  const span = to.getTime() - from.getTime();
  const pFrom = new Date(from.getTime() - span);
  const ev = (name: string, a: Date, b: Date) => s.events.filter((e) => e.name === name && inRange(e.createdAt, a, b));
  const sessions = (a: Date, b: Date) => new Set(ev("page_view", a, b).map((e) => e.sessionId ?? e.createdAt)).size;
  const leads = (a: Date, b: Date) => s.athletes.filter((x) => inRange(x.createdAt, a, b));
  const done = (a: Date, b: Date) => s.athletes.filter((x) => x.completedAt && inRange(x.completedAt, a, b));
  const contacts = (a: Date, b: Date) => s.athletes.filter((x) => x.contactRequestedAt && inRange(x.contactRequestedAt, a, b));
  const started = ev("assessment_start", from, to).length;
  return {
    visits: sessions(from, to), visitsPrev: sessions(pFrom, from),
    ctaClicks: ev("hero_cta_click", from, to).length,
    started,
    leads: leads(from, to).length, leadsPrev: leads(pFrom, from).length,
    completed: done(from, to).length, completedPrev: done(pFrom, from).length,
    completionRate: started ? (done(from, to).length / started) * 100 : null,
    contacts: contacts(from, to).length, contactsPrev: contacts(pFrom, from).length,
    students: s.athletes.filter((x) => STUDENT.has(x.stage)).length,
    revenue: s.athletes.reduce((t, x) => t + x.revenue, 0),
  };
}

export function funnel(athletes: TAthlete[]) {
  const rank = (id: string) => STAGES.findIndex((x) => x.id === id);
  return STAGES.map((st, i) => ({ ...st, count: athletes.filter((a) => rank(a.stage) >= i).length }));
}

export function segments(athletes: TAthlete[]) {
  const done = athletes.filter((a) => a.completedAt);
  return {
    registeredWithoutCoach: done.filter((a) => a.registeredWithoutCoach).length,
    beginners: done.filter((a) => a.beginner).length,
    experienced: done.filter((a) => a.experienced).length,
    needsBike: done.filter((a) => a.needsBike).length,
    viaCoach: athletes.filter((a) => a.viaCoach).length,
    withCoupon: athletes.filter((a) => a.coupon).length,
    profiles: (["A", "B", "C"] as const).map((p) => ({ id: p, count: done.filter((a) => a.profile === p).length })),
  };
}

export function byChannel(athletes: TAthlete[]) {
  const m = new Map<string, { leads: number; completed: number; contacts: number; students: number }>();
  for (const a of athletes) {
    const r = m.get(a.channel) ?? { leads: 0, completed: 0, contacts: 0, students: 0 };
    r.leads += 1;
    if (a.completedAt) r.completed += 1;
    if (a.contactRequestedAt) r.contacts += 1;
    if (STUDENT.has(a.stage)) r.students += 1;
    m.set(a.channel, r);
  }
  return [...m.entries()].map(([channel, v]) => ({ channel, ...v })).sort((x, y) => y.leads - x.leads);
}

/** Série diária de leads e diagnósticos concluídos (fuso de Brasília). */
export function daily(s: TSnapshot, from: Date, to: Date) {
  const key = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));
  const days: { day: string; leads: number; completed: number; visits: number }[] = [];
  for (let t = from.getTime(); t < to.getTime(); t += 86_400_000) days.push({ day: key(new Date(t).toISOString()), leads: 0, completed: 0, visits: 0 });
  const idx = new Map(days.map((d, i) => [d.day, i]));
  for (const a of s.athletes) {
    const i = idx.get(key(a.createdAt));
    if (i != null) days[i].leads += 1;
    if (a.completedAt) {
      const j = idx.get(key(a.completedAt));
      if (j != null) days[j].completed += 1;
    }
  }
  const seen = new Set<string>();
  for (const e of s.events as TEvent[]) {
    if (e.name !== "page_view") continue;
    const k = `${e.sessionId}:${key(e.createdAt)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const i = idx.get(key(e.createdAt));
    if (i != null) days[i].visits += 1;
  }
  return days;
}

/** "a••@email.com" e "•••-••42" sem permissão de dados pessoais. */
export function maskEmail(e: string) {
  return e.replace(/^(.).*(@.*)$/, "$1••$2");
}
export function maskPhone(p: string) {
  return p ? `•••-••${p.slice(-2)}` : "";
}
