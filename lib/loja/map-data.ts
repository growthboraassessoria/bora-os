// Dados do "Mapa de compras": só o necessário para o mapa, sem CPF, contato nem nome completo.
import { firstName, placeOf, pointsOf, type GeoSource } from "./geo";
import type { LOrder } from "./types";

export type MapOrder = {
  id: string;
  code: string;
  /** Só o primeiro nome. */
  first: string;
  cents: number;
  at: string;
  uf: string | null;
  city: string | null;
  district: string | null;
  /** País, quando a compra veio de fora do Brasil (pelo IP). */
  country: string | null;
  /** Fonte do local (estado/cidade). */
  placeSource: GeoSource | null;
  /** Coordenadas por fonte (do GPS ao IP). */
  pts: { source: "gps" | "cep" | "ip"; lat: number; lng: number; accuracy: number | null }[];
};

export type MapData = { orders: MapOrder[]; total: number; withGeo: number; withGps: number };

export function mapData(sold: LOrder[]): MapData {
  const orders: MapOrder[] = [];
  let withGps = 0;
  for (const o of sold) {
    if (!o.geo) continue;
    const pl = placeOf(o.geo);
    const pts = pointsOf(o.geo);
    if (pts.some((p) => p.source === "gps")) withGps++;
    orders.push({
      id: o.id, code: o.code, first: firstName(o.name), cents: o.totalCents, at: o.paidAt ?? o.createdAt,
      uf: pl.uf, city: pl.city, district: pl.district, country: pl.country && pl.country !== "BR" ? pl.country : null, placeSource: pl.source, pts,
    });
  }
  return { orders, total: sold.length, withGeo: orders.length, withGps };
}
