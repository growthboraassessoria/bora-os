import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { PageHead, Empty, th, td, cx } from "@/components/ui";
import { UfPicker } from "@/components/builder/Filters";
import { boraId, dateTime, num } from "@/lib/format";
import { visitPlace } from "@/lib/units";

export const metadata = { title: "Check-ins" };
const PAGE = 50;

type SP = Record<string, string | undefined>;
type Ev = { id: string; created_at: string; lead_id: string | null; props: Record<string, unknown> | null };
type Lead = { id: string; bora_number: number; first_name: string; last_name: string; city: string; state: string; anonymized_at: string | null };

export default async function Checkins({ searchParams }: { searchParams: Promise<SP> }) {
  const a = await requirePerm("builder.leads.read");
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const uf = (sp.uf ?? "").trim().toUpperCase();
  const scoped = a.ufs?.length ? a.ufs : null;
  const unitUf = uf && (!scoped || scoped.includes(uf)) ? uf : "";
  const db = adminClient();
  let query = db.from("events").select("id,created_at,lead_id,props", { count: "exact" }).eq("name", "unit_checkin").order("created_at", { ascending: false });
  if (unitUf) query = query.eq("props->>unit_uf", unitUf);
  else if (scoped) query = query.in("props->>unit_uf", scoped);
  const from = (page - 1) * PAGE;
  const { data, count, error } = await query.range(from, from + PAGE - 1);
  const rows = (data ?? []) as Ev[];
  const ids = [...new Set(rows.map((e) => e.lead_id).filter((id): id is string => !!id))];
  const leads = new Map<string, Lead>();
  if (ids.length) {
    const { data: ls } = await db.from("leads").select("id,bora_number,first_name,last_name,city,state,anonymized_at").in("id", ids);
    for (const l of (ls ?? []) as Lead[]) leads.set(l.id, l);
  }
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-line p-4 md:px-6">
        <PageHead
          eyebrow="Builder · Check-ins"
          title={`${num(total)} ${total === 1 ? "entrada" : "entradas"} nas unidades`}
          desc="Quem da campanha entrou numa Unidade BORA. Cada linha diz a praça (pela localização ou pela lista cadastrada)."
          right={<UfPicker value={uf || undefined} allowed={a.ufs} />}
        />
      </div>
      {error && <p className="px-4 py-3 text-danger md:px-6">Não foi possível carregar os check-ins agora.</p>}

      <ul className="divide-y divide-line md:hidden">
        {rows.map((e) => {
          const l = e.lead_id ? leads.get(e.lead_id) : null;
          return (
            <li key={e.id}>
              {l ? (
                <Link href={`/builder/cadastros?id=${l.id}`} className="press flex flex-col gap-1 px-4 py-3">
                  <span className="flex justify-between gap-2">
                    <span className="truncate font-medium">{l.anonymized_at ? "Anonimizado" : `${l.first_name} ${l.last_name}`}</span>
                    <span className="mono shrink-0 text-[11px] text-fg-3">{dateTime(e.created_at)}</span>
                  </span>
                  <span className="text-[13px] text-fg-2">{visitPlace(e.props)}</span>
                  <span className="text-[13px] text-fg-3">{boraId(l.bora_number)} · {l.city} {l.state}</span>
                </Link>
              ) : (
                <div className="px-4 py-3">
                  <p className="text-fg-3">Cadastro apagado</p>
                  <p className="text-[13px] text-fg-2">{visitPlace(e.props)}</p>
                  <p className="mono text-[11px] text-fg-3">{dateTime(e.created_at)}</p>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <div className="hidden min-h-0 flex-1 overflow-auto md:block">
        <table className="w-full min-w-[820px]">
          <thead className="sticky top-0 z-10 bg-bg">
            <tr>
              <th className={th}>Quando</th>
              <th className={th}>Membro</th>
              <th className={th}>Cidade do cadastro</th>
              <th className={th}>Unidade</th>
              <th className={th}>Operador</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => {
              const l = e.lead_id ? leads.get(e.lead_id) : null;
              const op = String(e.props?.operator ?? "").trim();
              return (
                <tr key={e.id} className="group relative hover:bg-surface-2">
                  <td className={`${td} mono text-fg-3`}>{dateTime(e.created_at)}</td>
                  <td className={`${td} text-fg`}>
                    {l ? (
                      <Link href={`/builder/cadastros?id=${l.id}`} className="after:absolute after:inset-0">
                        <span className="mono text-fg-3">{boraId(l.bora_number)}</span>{" "}
                        {l.anonymized_at ? <span className="text-fg-3">Anonimizado</span> : `${l.first_name} ${l.last_name}`}
                      </Link>
                    ) : <span className="text-fg-3">Cadastro apagado</span>}
                  </td>
                  <td className={td}>{l ? <>{l.city} <span className="text-fg-3">{l.state}</span></> : "—"}</td>
                  <td className={td}>{visitPlace(e.props)}</td>
                  <td className={cx(td, "text-fg-2")}>{op || "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && !error && <Empty title="Nenhuma entrada validada ainda." />}
      </div>
      {!rows.length && !error && <div className="md:hidden"><Empty title="Nenhuma entrada validada ainda." /></div>}

      <div className="flex h-12 shrink-0 items-center justify-between border-t border-line px-4 md:h-11 md:px-6">
        <p className="mono text-[11px] text-fg-3">página {page} de {pages}</p>
        <div className="flex gap-1">
          <Link aria-disabled={page <= 1} href={qs(sp, { page: String(page - 1) })} className={cx("rounded-sm border border-line-strong px-2.5 py-1 text-[12px]", page <= 1 && "pointer-events-none opacity-40")}>Anterior</Link>
          <Link aria-disabled={page >= pages} href={qs(sp, { page: String(page + 1) })} className={cx("rounded-sm border border-line-strong px-2.5 py-1 text-[12px]", page >= pages && "pointer-events-none opacity-40")}>Próxima</Link>
        </div>
      </div>
    </div>
  );
}

function qs(sp: SP, patch: SP) {
  const n = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...sp, ...patch })) if (v) n.set(k, v);
  const s = n.toString();
  return s ? `?${s}` : "?";
}
