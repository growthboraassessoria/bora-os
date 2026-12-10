// Road to Boston: acesso ao schema rtb pelo servidor do OS. Cada operação roda numa transação com o papel e as claims
// de quem pediu (igual ao PostgREST): o RLS do rtb vale sempre, inclusive para a equipe.
// Conexão própria (RTB_DATABASE_URL): em produção, o usuário rtb_app no pooler do zivjyy (o mesmo do site do Boston).
import "server-only";
import postgres from "postgres";

export type Tx = postgres.TransactionSql;

type Claims = { sub: string; email?: string | null };

const g = globalThis as unknown as { __rtbSql?: postgres.Sql };

export function db(): postgres.Sql {
  if (g.__rtbSql) return g.__rtbSql;
  const url = process.env.RTB_DATABASE_URL;
  if (!url) throw new DbUnavailableError("RTB_DATABASE_URL ausente");
  const client = postgres(url, {
    prepare: false, // obrigatório no pooler em modo transação
    max: Number(process.env.RTB_DB_POOL_MAX ?? (process.env.VERCEL ? 3 : 6)),
    idle_timeout: 20,
    connect_timeout: 8,
    ssl: process.env.RTB_DATABASE_SSL === "disable" ? false : "require",
    onnotice: () => {},
    connection: { application_name: "bora-os-boston" },
  });
  g.__rtbSql = client;
  return client;
}

export class DbUnavailableError extends Error {
  override name = "DbUnavailableError";
}

async function withRole<T>(role: "authenticated" | "service_role", claims: Claims | null, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return db().begin(async (tx) => {
    // Papel fixo da lista acima (nunca vem do cliente).
    await tx.unsafe(`set local role ${role}`);
    if (claims) {
      await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: claims.sub, email: claims.email ?? null, role, aud: "authenticated" })}, true)`;
    }
    return fn(tx);
  }) as Promise<T>;
}

/** Membro do OS (id vindo da sessão verificada pelo OS, com segundo fator). */
export function asUser<T>(user: { id: string; email?: string | null }, fn: (tx: Tx) => Promise<T>) {
  return withRole("authenticated", { sub: user.id, email: user.email }, fn);
}

/** Rotinas do servidor (fila de e-mail). Nunca a partir de dado do cliente sem validação. */
export function asService<T>(fn: (tx: Tx) => Promise<T>) {
  return withRole("service_role", null, fn);
}

/** Traduz o erro do banco (raise exception 'codigo') para um código estável. */
export function dbErrorCode(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  const m = msg.match(/^([a-z_]+)(?::([a-z_]+))?/);
  if (!m) return "unexpected";
  return m[2] ? `${m[1]}:${m[2]}` : m[1]!;
}
