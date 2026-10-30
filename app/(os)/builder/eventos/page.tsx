import { requirePerm } from "@/lib/auth";
import { rpc } from "@/lib/builder";
import { PageHead } from "@/components/ui";
import { LiveDeck } from "./LiveDeck";
import type { Ev } from "./LiveFeed";
import type { CityGeo } from "./geo";

export const metadata = { title: "Ao vivo" };

export default async function AoVivo() {
  const a = await requirePerm("builder.analytics.read");
  const [events, geo] = await Promise.all([
    rpc<Ev[]>(a.db, "recent_events", { f: { limit: 200 } }),
    a.db.from("cities").select("slug,name,uf,lat,lng"),
  ]);
  const cities: CityGeo[] = (geo.data ?? [])
    .map((row) => ({ slug: String(row.slug), name: String(row.name), uf: String(row.uf), lat: Number(row.lat), lng: Number(row.lng) }))
    .filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lng));
  return (
    <div className="p-4 md:p-6">
      <PageHead eyebrow="Builder · Ao vivo" title="O que está acontecendo na LP" desc="Satélite em tempo real: acessos, cadastros e localização. Clique no ponto ou na linha do tempo. Loop rebobina os últimos eventos." />
      <LiveDeck initial={events ?? []} cities={cities} />
    </div>
  );
}
