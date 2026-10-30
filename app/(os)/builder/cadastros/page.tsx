import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { rpc, type LeadRow, type LeadDetail } from "@/lib/builder";
import { filtersFrom } from "@/lib/leadFilters";
import { boraId, num, date } from "@/lib/format";
import { Chip, Empty, cx } from "@/components/ui";
import { Avatar } from "@/components/Avatar";
import { ChevronRight } from "lucide-react";
import { signAvatarRows } from "@/lib/avatar";
import { LeadFilters } from "./LeadFilters";
import { Inspector } from "./Inspector";
import { LeadBulkTable } from "./LeadBulkTable";

export const metadata = { title: "Cadastros" };
const PAGE = 50;

type SP = Record<string, string | undefined>;

function href(sp: SP, patch: SP) {
  const n = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...sp, ...patch })) if (v) n.set(k, v);
  return `?${n}`;
}

export default async function Cadastros({ searchParams }: { searchParams: Promise<SP> }) {
  const a = await requirePerm("builder.leads.read");
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  let error: string | null = null;
  let res: { total: number; rows: LeadRow[]; pii: boolean } = { total: 0, rows: [], pii: false };
  try {
    res = await rpc(a.db, "search_leads", { f: { ...filtersFrom(sp), limit: PAGE, offset: (page - 1) * PAGE } });
  } catch (e) {
    error = (e as Error).message.includes("pii") ? "Buscar por e-mail, telefone ou CPF exige a permissão de dados pessoais." : "Não foi possível buscar agora.";
  }
  const selectedRaw = sp.id ? await rpc<LeadDetail | null>(a.db, "get_lead", { p_id: sp.id, p_reveal: false }).catch(() => null) : null;
  const [rows, selectedList] = await Promise.all([
    signAvatarRows(res.rows),
    signAvatarRows(selectedRaw ? [selectedRaw] : []),
  ]);
  res = { ...res, rows };
  const selected = selectedList[0] ?? null;
  const pages = Math.max(1, Math.ceil(res.total / PAGE));
  const closeHref = href(sp, { id: undefined });

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="border-b border-line p-4 md:px-6">
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <p className="eyebrow max-md:hidden">Builder · Cadastros</p>
              <h1 className="mt-1 text-[20px] font-semibold tracking-tight">{num(res.total)} {res.total === 1 ? "cadastro" : "cadastros"}</h1>
            </div>
            <Chip tone="outline" className="max-md:hidden">contato mascarado{a.perms.has("builder.leads.pii") ? " · revele na ficha" : ""}</Chip>
          </div>
          <LeadFilters sp={sp} allowed={a.ufs} canPii={a.perms.has("builder.leads.pii")} canCreate={a.perms.has("builder.leads.create")} canExport={a.perms.has("builder.leads.export")} total={res.total} />
          {error && <p className="mt-2 text-danger">{error}</p>}
        </div>

        {/* Celular: lista no estilo iOS */}
        <ul className="divide-y divide-line md:hidden">
          {res.rows.map((r) => (
            <li key={r.id}>
              <Link href={href(sp, { id: r.id })} scroll={false} className={cx("press flex items-center gap-3 px-4 py-3", sp.id === r.id && "bg-surface-2")}>
                <Avatar url={r.anonymized_at ? null : r.photo_url} name={`${r.first_name} ${r.last_name}`} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[15px] font-medium text-fg">{r.anonymized_at ? "Anonimizado" : `${r.first_name} ${r.last_name}`}</span>
                    <span className="mono shrink-0 text-[11px] text-fg-3">{date(r.created_at)}</span>
                  </span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-[13px] text-fg-2">
                    <span className="mono text-fg-3">{boraId(r.bora_number)}</span>
                    <span className="truncate">{r.city} · {r.state}</span>
                    {r.founder && <Chip tone="signal">fundador</Chip>}
                    {r.referred_by && <Chip>indicado</Chip>}
                  </span>
                </span>
                <ChevronRight size={16} className="shrink-0 text-fg-3" />
              </Link>
            </li>
          ))}
        </ul>
        {!res.rows.length && !error && <div className="md:hidden"><Empty title="Nenhum cadastro com esses filtros." /></div>}

        <LeadBulkTable
          key={Object.entries(sp).filter(([key]) => key !== "id").sort().map(([key, value]) => `${key}=${value ?? ""}`).join("&")}
          rows={res.rows}
          sp={sp}
          canEdit={a.perms.has("builder.leads.edit")}
          canDelete={a.perms.has("builder.leads.delete")}
        />

        <div className="flex h-12 shrink-0 items-center justify-between border-t border-line px-4 md:h-11 md:px-6">
          <p className="mono text-[11px] text-fg-3">página {page} de {pages}</p>
          <div className="flex gap-1">
            <Link aria-disabled={page <= 1} href={href(sp, { page: String(page - 1) })} scroll={false} className={cx("rounded-sm border border-line-strong px-2.5 py-1 text-[12px]", page <= 1 && "pointer-events-none opacity-40")}>Anterior</Link>
            <Link aria-disabled={page >= pages} href={href(sp, { page: String(page + 1) })} scroll={false} className={cx("rounded-sm border border-line-strong px-2.5 py-1 text-[12px]", page >= pages && "pointer-events-none opacity-40")}>Próxima</Link>
          </div>
        </div>
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 max-xl:[animation:sheet-up_280ms_cubic-bezier(0.32,0.72,0,1)] max-md:pt-[env(safe-area-inset-top)] max-md:bg-surface xl:static xl:z-auto">
          <Inspector key={selected.id + (selected.updated_at ?? "")} lead={selected} closeHref={closeHref}
            perms={{ edit: a.perms.has("builder.leads.edit"), anonymize: a.perms.has("builder.leads.anonymize"), delete: a.perms.has("builder.leads.delete"), pii: a.perms.has("builder.leads.pii") }} />
        </div>
      )}
    </div>
  );
}
