// Utilitários da gestão de candidatos (sem acesso a dados; usado no servidor e no navegador).
import type { TAthlete } from "./types";

/** Link do WhatsApp do candidato com a primeira mensagem pronta. */
export function waLink(phone: string, name: string, me: string): string | null {
  const d = phone.replace(/\D/g, "");
  if (d.length < 10) return null;
  const first = name.trim().split(/\s+/)[0] ?? "";
  const meFirst = me.trim().split(/\s+/)[0] ?? "";
  const text = `Oi, ${first}! Aqui é ${meFirst ? `${meFirst}, ` : ""}do time BORA TRI. Vi seu cadastro no Projeto Triathlon 70.3 Brasília e quero te conhecer melhor. Podemos conversar?`;
  return `https://wa.me/${d.startsWith("55") ? d : `55${d}`}?text=${encodeURIComponent(text)}`;
}

/** Dia de hoje em Brasília (AAAA-MM-DD), para comparar prazos. */
export function todayBR(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now);
}
const dayBR = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));

export type Due = "overdue" | "today" | "upcoming" | "none";
export function dueOf(x: Pick<TAthlete, "nextActionAt">, now = new Date()): Due {
  if (!x.nextActionAt) return "none";
  const t = todayBR(now);
  const d = dayBR(x.nextActionAt);
  return d < t ? "overdue" : d === t ? "today" : "upcoming";
}

/** Candidato aberto = ainda em negociação. */
export const OPEN = new Set(["new", "in_contact", "proposal_sent", "not_now"]);

/** "Novo sem contato": situação Novo e sem registro de contato. */
export const untouched = (x: Pick<TAthlete, "commercialStatus" | "lastTouchAt">) => x.commercialStatus === "new" && !x.lastTouchAt;

export function shortDateTime(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/** Valor para <input type="datetime-local"> no horário de Brasília. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const p = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  return p.replace(" ", "T");
}
