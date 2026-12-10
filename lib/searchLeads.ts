import "server-only";
import type { Db } from "@/lib/supabase/server";
import { rpc, type LeadRow } from "@/lib/builder";
import { expandUtmSource } from "@/lib/utmAliases";

type SearchF = Record<string, unknown>;
type SearchPack = { total: number; rows: LeadRow[]; pii: boolean; can_reveal?: boolean };

function sortKey(r: LeadRow, sort: string) {
  if (sort === "bora_number") return r.bora_number;
  if (sort === "first_name") return `${r.first_name} ${r.last_name}`.toLowerCase();
  if (sort === "city") return r.city?.toLowerCase() ?? "";
  if (sort === "state") return r.state?.toLowerCase() ?? "";
  return r.created_at;
}

/** Busca cadastros expandindo aliases de fonte (instagram ↔ ig, meta ↔ facebook…). */
export async function searchLeads(db: Db, f: SearchF): Promise<SearchPack> {
  const aliases = expandUtmSource(typeof f.source === "string" ? f.source : null);
  const limit = Math.min(Math.max(Number(f.limit) || 50, 1), 500);
  const offset = Math.max(Number(f.offset) || 0, 0);
  const sort = typeof f.sort === "string" ? f.sort : "created_at";
  const dir = f.dir === "asc" ? "asc" : "desc";

  if (!aliases || aliases.length <= 1) {
    const source = aliases?.[0] ?? f.source ?? null;
    return rpc<SearchPack>(db, "search_leads", { f: { ...f, source, limit, offset } });
  }

  const packs = await Promise.all(
    aliases.map((source) =>
      rpc<SearchPack>(db, "search_leads", { f: { ...f, source, limit: 500, offset: 0 } }).catch(
        (): SearchPack => ({ total: 0, rows: [], pii: false }),
      ),
    ),
  );
  const byId = new Map<string, LeadRow>();
  for (const p of packs) for (const r of p.rows ?? []) byId.set(r.id, r);
  const rows = [...byId.values()].sort((a, b) => {
    const ka = sortKey(a, sort);
    const kb = sortKey(b, sort);
    const cmp = ka < kb ? -1 : ka > kb ? 1 : 0;
    return dir === "asc" ? cmp : -cmp;
  });
  return {
    total: rows.length,
    rows: rows.slice(offset, offset + limit),
    pii: packs[0]?.pii ?? false,
    can_reveal: packs[0]?.can_reveal,
  };
}
