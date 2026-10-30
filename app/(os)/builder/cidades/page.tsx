import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { rpc, SITE_ID } from "@/lib/builder";
import { num } from "@/lib/format";
import { PageHead, Panel, Bar, Chip, Empty, th, td } from "@/components/ui";
import { UFS, UfPicker } from "@/components/builder/Filters";
import { stateName, US_UFS } from "@/lib/geo/states";
import { WhatsappLinks } from "./WhatsappLinks";
import { MissionMap, type MapCity } from "./MissionMap";

export const metadata = { title: "Cidades" };
type City = { slug: string; name: string; uf: string; approx: boolean; leads: number; founders: number; last7: number; pct: number; slots_left: number };
type State = { uf: string; name: string; whatsapp_url: string | null; leads: number };

export default async function Cidades({ searchParams }: { searchParams: Promise<{ uf?: string; cidade?: string }> }) {
  const a = await requirePerm("builder.dashboard.read");
  const sp = await searchParams;
  const d = await rpc<{ rows: City[]; goal: number; slots: number; states: State[] }>(a.db, "cities", { f: { uf: sp.uf || null, site_id: SITE_ID } });
  const geoQuery = a.db.from("cities").select("slug,name,uf,lat,lng");
  const [{ data: geo }, settings] = await Promise.all([
    a.ufs?.length ? geoQuery.in("uf", a.ufs) : geoQuery,
    a.db.schema("builder").from("site_settings").select("settings").eq("site_id", SITE_ID).maybeSingle(),
  ]);
  const coords = new Map((geo ?? []).map((row) => [row.slug as string, { lat: Number(row.lat), lng: Number(row.lng) }]));
  const mapCities: MapCity[] = d.rows.map((row) => {
    const point = coords.get(row.slug);
    return { ...row, lat: Number.isFinite(point?.lat) ? point!.lat : null, lng: Number.isFinite(point?.lng) ? point!.lng : null };
  });
  const byUf = new Map(d.states.map((s) => [s.uf, { ...s, name: s.name || stateName(s.uf) }]));
  for (const uf of [...UFS, ...US_UFS]) {
    if (!byUf.has(uf)) byUf.set(uf, { uf, name: stateName(uf), whatsapp_url: null, leads: 0 });
  }
  const allStates = [...byUf.values()];
  const groupCities = (geo ?? []).map((row) => ({ slug: String(row.slug), name: String(row.name), uf: String(row.uf) }));
  const cityGroups = ((settings.data?.settings as { city_whatsapp?: Record<string, string> } | null)?.city_whatsapp) ?? {};
  const mapStates = allStates.map((s) => ({ uf: s.uf, name: s.name, leads: s.leads }));
  const withGroup = allStates.filter((s) => s.whatsapp_url).length + Object.keys(cityGroups).length;
  const rankingHref = (cidade: string, uf: string) => `?uf=${encodeURIComponent(uf)}&cidade=${encodeURIComponent(cidade)}`;

  return (
    <div className="p-4 md:p-6">
      <PageHead eyebrow="Builder · Cidades" title="Ranking de cidades" desc={`Meta de ${num(d.goal)} pessoas por cidade e ${d.slots} vagas de Fundador. Os dois números mudam em Configurações.`} right={<UfPicker value={sp.uf} allowed={a.ufs} />} />
      <div className="mb-4">
        <MissionMap cities={mapCities} states={mapStates} uf={sp.uf} citySlug={sp.cidade} canPeople={a.perms.has("builder.leads.read")} />
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Panel eyebrow="Ranking" title={`${d.rows.length} cidades com cadastro`} pad={false} className="xl:col-span-2">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead><tr>
                <th className={th}>#</th><th className={th}>Cidade</th><th className={`${th} w-[34%]`}>Meta</th>
                <th className={`${th} text-right`}>Pessoas</th><th className={`${th} text-right`}>7 dias</th><th className={`${th} text-right`}>Fundadores</th><th className={`${th} text-right`}>Vagas</th>
              </tr></thead>
              <tbody>
                {d.rows.map((c, i) => (
                  <tr key={c.slug} className="hover:bg-surface-2">
                    <td className={`${td} num text-fg-3`}>{i + 1}</td>
                    <td className={td}>
                      <Link href={rankingHref(c.slug, c.uf)} scroll={false} className="hover:text-fg">{c.name} <span className="text-fg-3">{c.uf}</span></Link>
                      {c.approx && <Chip tone="outline" className="ml-1">local aprox.</Chip>}
                    </td>
                    <td className={td}><div className="flex items-center gap-2"><Bar value={c.pct} max={100} /><span className="num w-10 text-right text-fg-3">{c.pct}%</span></div></td>
                    <td className={`${td} num text-right text-fg`}>{num(c.leads)}</td>
                    <td className={`${td} num text-right text-fg-2`}>{c.last7 ? `+${num(c.last7)}` : "—"}</td>
                    <td className={`${td} num text-right`}>{num(c.founders)}</td>
                    <td className={`${td} num text-right text-fg-3`}>{num(c.slots_left)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!d.rows.length && <Empty title="Nenhuma cidade com cadastro." />}
        </Panel>
        <Panel eyebrow="Comunidades" title={`Grupos de WhatsApp · ${withGroup} ativos`}>
          <WhatsappLinks states={allStates} cities={groupCities} cityGroups={cityGroups} canEdit={a.perms.has("builder.sites.edit")} />
        </Panel>
      </div>
    </div>
  );
}
