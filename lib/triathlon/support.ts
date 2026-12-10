// "Entrar como o atleta" (modo suporte). O OS gera um link de uso rápido (2 minutos) assinado com TRI_SUPPORT_SECRET,
// o mesmo segredo que fica no site. O site confere a assinatura e abre a área do atleta em modo só leitura, com aviso.
import "server-only";
import { createHmac, randomUUID } from "node:crypto";

export const SUPPORT_TTL_MS = 2 * 60 * 1000;

function secret(): string | null {
  const s = process.env.TRI_SUPPORT_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV !== "production") return "dev-suporte-nao-usar-em-producao-000000";
  return null;
}

export function supportConfigured() {
  return !!secret() && !!(process.env.TRI_PUBLIC_URL ?? (process.env.NODE_ENV !== "production" ? "x" : ""));
}

export function supportLink(athleteId: string, by: string): string {
  const s = secret();
  if (!s) throw new Error("suporte_nao_configurado");
  const base = (process.env.TRI_PUBLIC_URL || "http://localhost:3520").replace(/\/$/, "");
  const enc = Buffer.from(JSON.stringify({ aid: athleteId, by: by.slice(0, 60), exp: Date.now() + SUPPORT_TTL_MS, n: randomUUID() })).toString("base64url");
  const sig = createHmac("sha256", s).update(`support:${enc}`).digest("base64url");
  return `${base}/triathlon/brasilia/suporte?t=${enc}.${sig}`;
}

/** Link de "criar senha" da área do atleta: vale 48 h e só até a próxima troca de senha (o site confere). */
export const PASSWORD_LINK_TTL_MS = 48 * 60 * 60 * 1000;

export function passwordLink(athleteId: string): string {
  const s = secret();
  if (!s) throw new Error("suporte_nao_configurado");
  const base = (process.env.TRI_PUBLIC_URL || "http://localhost:3520").replace(/\/$/, "");
  const now = Date.now();
  const enc = Buffer.from(JSON.stringify({ aid: athleteId, iat: now, exp: now + PASSWORD_LINK_TTL_MS, n: randomUUID() })).toString("base64url");
  const sig = createHmac("sha256", s).update(`password:${enc}`).digest("base64url");
  return `${base}/triathlon/brasilia/criar-senha?t=${enc}.${sig}`;
}
