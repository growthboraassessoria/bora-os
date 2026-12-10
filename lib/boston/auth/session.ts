// Road to Boston dentro do BORA OS. Duas camadas:
//  1. O OS decide quem entra no módulo: membro ativo, com segundo fator, e a permissão boston.read (Admin › Papéis).
//  2. O Road to Boston decide o que cada um faz lá dentro: papéis próprios em rtb.user_roles
//     (super_admin, technical_director, coach…), conferidos aqui e de novo pelo RLS do banco.
// O id é o mesmo nos dois (o OS e o Boston usam o mesmo Supabase Auth).
import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getAuth, requirePerm } from "@/lib/auth";
import { asUser } from "@/lib/boston/db";

export type SessionUser = { id: string; email: string };

export type StaffRole = "super_admin" | "growth" | "technical_director" | "coach" | "commercial" | "membership_verifier" | "partner_operator";

export type StaffContext = { user: SessionUser; roles: { role: StaffRole; scopePolo: string | null; partnerId: string | null }[] };

/** Membro do OS com acesso ao módulo, ou null. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const a = await getAuth();
  if (a.stage !== "ok" || !a.perms.has("boston.read")) return null;
  return { id: a.member.user_id, email: a.member.email };
});

/** Papéis do Road to Boston vindos do banco (nunca de claim do cliente). */
export const getStaffContext = cache(async (): Promise<StaffContext | null> => {
  const user = await getSessionUser();
  if (!user) return null;
  const rows = await asUser(user, (tx) => tx`
    select role, scope_polo, partner_id from rtb.user_roles where user_id = ${user.id} and revoked_at is null`);
  if (!rows.length) return null;
  return { user, roles: rows.map((r) => ({ role: r.role as StaffRole, scopePolo: r.scope_polo, partnerId: r.partner_id })) };
});

export function hasRole(ctx: StaffContext | null, ...roles: StaffRole[]) {
  return !!ctx && ctx.roles.some((r) => roles.includes(r.role));
}

/** Login do OS + boston.read; depois o papel no Road to Boston. Sem papel: tela explicando como pedir acesso. */
export async function requireStaff(...roles: StaffRole[]): Promise<StaffContext> {
  await requirePerm("boston.read");
  const ctx = await getStaffContext();
  if (!ctx || (roles.length > 0 && !hasRole(ctx, ...roles))) redirect("/boston/sem-papel");
  return ctx;
}
