// Marcas de navegação do Road to Boston: "rtb:<papel>" para cada papel ativo em rtb.user_roles.
// Se o banco do Boston não responder, o resto do OS continua funcionando (o módulo só não lista as telas).
import "server-only";
import { asUser } from "@/lib/boston/db";

export async function bostonNavMarks(userId: string, email: string): Promise<string[]> {
  try {
    const rows = await asUser({ id: userId, email }, (tx) => tx`
      select distinct role from rtb.user_roles where user_id = ${userId} and revoked_at is null`);
    return rows.map((r) => `rtb:${r.role as string}`);
  } catch (e) {
    console.error("[boston] papéis indisponíveis:", (e as Error).message);
    return [];
  }
}
