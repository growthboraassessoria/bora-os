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
      <PageHead eyebrow="Builder · Ao vivo" title="O que está acontecendo na LP" desc="Mapa operacional em tempo real. Arraste, dê zoom, clique no agrupamento para abrir, na trilha para ir ao ponto. Seguir só entra se você ligar." />
      <LiveDeck initial={events ?? []} cities={cities} />
    </div>
  );
}
