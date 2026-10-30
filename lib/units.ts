// Praças físicas da BORA, as mesmas da LP. Um id por ponto de recepção.
// `lat`/`lng`: local principal de treino (OpenStreetMap). `radius_m`: raio em que a localização conta como "nesta unidade".
export type DoorUnit = { id: string; slug: string; city: string; uf: string; spot?: string; lat: number; lng: number; radius_m: number };

const R = 1200;

export const DOOR_UNITS: DoorUnit[] = [
  { id: "sp-sao-paulo", slug: "sp-sao-paulo", city: "São Paulo", uf: "SP", lat: -23.5877, lng: -46.6585, radius_m: R },
  { id: "sp-sao-jose-dos-campos", slug: "sp-sao-jose-dos-campos", city: "São José dos Campos", uf: "SP", lat: -23.1983, lng: -45.8953, radius_m: R },
  { id: "sp-indaiatuba", slug: "sp-indaiatuba", city: "Indaiatuba", uf: "SP", lat: -23.0784, lng: -47.2008, radius_m: R },
  { id: "mg-belo-horizonte-belvedere", slug: "mg-belo-horizonte", city: "Belo Horizonte", uf: "MG", spot: "Belvedere", lat: -19.9731, lng: -43.9428, radius_m: R },
  { id: "mg-belo-horizonte-pampulha", slug: "mg-belo-horizonte", city: "Belo Horizonte", uf: "MG", spot: "Pampulha", lat: -19.852, lng: -43.9775, radius_m: R },
  { id: "mg-lagoa-santa", slug: "mg-lagoa-santa", city: "Lagoa Santa", uf: "MG", lat: -19.6386, lng: -43.8861, radius_m: R },
  { id: "mg-itabira", slug: "mg-itabira", city: "Itabira", uf: "MG", lat: -19.6358, lng: -43.2086, radius_m: R },
  { id: "mg-divinopolis", slug: "mg-divinopolis", city: "Divinópolis", uf: "MG", lat: -20.1266, lng: -44.8843, radius_m: R },
  { id: "mg-oliveira", slug: "mg-oliveira", city: "Oliveira", uf: "MG", lat: -20.6926, lng: -44.8268, radius_m: R },
  { id: "mg-lagoa-da-prata", slug: "mg-lagoa-da-prata", city: "Lagoa da Prata", uf: "MG", lat: -20.0311, lng: -45.5425, radius_m: R },
  { id: "rj-rio-de-janeiro", slug: "rj-rio-de-janeiro", city: "Rio de Janeiro", uf: "RJ", lat: -22.9791, lng: -43.2126, radius_m: R },
  { id: "es-vitoria", slug: "es-vitoria", city: "Vitória", uf: "ES", lat: -20.2711, lng: -40.276, radius_m: R },
  { id: "sc-balneario-camboriu", slug: "sc-balneario-camboriu", city: "Balneário Camboriú", uf: "SC", lat: -27.0047, lng: -48.6251, radius_m: R },
  { id: "rn-natal", slug: "rn-natal", city: "Natal", uf: "RN", lat: -5.8378, lng: -35.204, radius_m: R },
  { id: "pe-recife", slug: "pe-recife", city: "Recife", uf: "PE", lat: -8.0369, lng: -34.9048, radius_m: R },
  { id: "df-brasilia", slug: "df-brasilia", city: "Brasília", uf: "DF", lat: -15.78, lng: -47.93, radius_m: 4000 },
  { id: "us-fl-miami", slug: "us-fl-miami", city: "Miami", uf: "US-FL", lat: 25.77, lng: -80.19, radius_m: 1500 },
];

/** Até onde sugerimos a unidade pela localização da recepção (parques são grandes). */
export const GPS_SUGGEST_M = 5000;

export function doorUnitsFor(ufs: string[] | null | undefined): DoorUnit[] {
  if (!ufs?.length) return DOOR_UNITS;
  const set = new Set(ufs);
  return DOOR_UNITS.filter((u) => set.has(u.uf) || (u.uf.startsWith("US-") && set.has(u.uf.replace(/^US-/, ""))));
}

export function doorUnit(id: string): DoorUnit | null {
  return DOOR_UNITS.find((u) => u.id === id) ?? null;
}

/** Nome que a pessoa lê: "Unidade BORA Belvedere", "Unidade BORA São Paulo". */
export function boraUnitName(u: { city: string; spot?: string | null }): string {
  return `Unidade BORA ${u.spot || u.city}`;
}

export function unitLabel(u: Pick<DoorUnit, "city" | "uf" | "spot">): string {
  const uf = u.uf.replace(/^US-/, "");
  return [boraUnitName(u), uf].filter(Boolean).join(" · ");
}

export function visitPlace(props: Record<string, unknown> | null | undefined): string {
  const p = props ?? {};
  const city = String(p.unit_city ?? "").trim();
  if (!city) return "Unidade BORA";
  return unitLabel({ city, uf: String(p.unit_uf ?? ""), spot: String(p.unit_spot ?? "") || undefined });
}

export function metersBetween(aLat: number, aLng: number, bLat: number, bLng: number) {
  const r = Math.PI / 180;
  const dLat = (bLat - aLat) * r;
  const dLng = (bLng - aLng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function nearestDoorUnit(lat: number, lng: number, units: DoorUnit[] = DOOR_UNITS): { unit: DoorUnit; meters: number } | null {
  let best: { unit: DoorUnit; meters: number } | null = null;
  for (const unit of units) {
    const meters = metersBetween(lat, lng, unit.lat, unit.lng);
    if (!best || meters < best.meters) best = { unit, meters };
  }
  return best;
}

export function formatMeters(m: number) {
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km`;
}
