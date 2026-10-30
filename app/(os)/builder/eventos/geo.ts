import { BRAZIL_CAM, STATE_CAM, US_CAM, US_STATE_CAM, stateName } from "@/lib/geo/states";
import type { Ev } from "./LiveFeed";

export type CityGeo = { slug: string; name: string; uf: string; lat: number; lng: number };
export type Spot = { lat: number; lng: number; zoom: number; label: string; uf?: string; slug?: string };

function hash01(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return ((h >>> 0) % 1000) / 1000;
}

export function jitter(lat: number, lng: number, id: string, spread: number) {
  const a = hash01(id) * Math.PI * 2;
  const r = (0.2 + hash01(id.slice(4))) * spread;
  return { lat: lat + Math.cos(a) * r, lng: lng + Math.sin(a) * r * 1.15 };
}

function camOf(uf: string) {
  return STATE_CAM[uf] ?? (US_STATE_CAM[uf] ? { uf, name: stateName(uf), ...US_STATE_CAM[uf] } : null);
}

function cityOfPath(path: string | null) {
  if (!path) return null;
  const br = path.match(/^\/cidade\/([a-z0-9-]+)/);
  if (br) return br[1];
  const us = path.match(/^\/us\/city\/([a-z0-9-]+)/);
  if (us) return `us-${us[1]}`;
  return null;
}

export function locate(ev: Ev, cities: CityGeo[]): Spot {
  const path = ev.path ?? "";
  const props = ev.props ?? {};
  const near = typeof props.near === "string" && props.near ? props.near : null;
  const slug = near || cityOfPath(path);
  if (slug) {
    const city = cities.find((c) => c.slug === slug);
    if (city) return { lat: city.lat, lng: city.lng, zoom: 12.4, label: city.name, uf: city.uf, slug: city.slug };
  }
  if (ev.lead) {
    const city = cities.find((c) => c.uf === ev.lead!.state && c.name.toLowerCase() === ev.lead!.city.toLowerCase());
    if (city) {
      const p = jitter(city.lat, city.lng, ev.id, 0.012);
      return { lat: p.lat, lng: p.lng, zoom: 12.2, label: `${ev.lead.city}`, uf: ev.lead.state, slug: city.slug };
    }
    const st = camOf(ev.lead.state);
    if (st) {
      const p = jitter(st.lat, st.lng, ev.id, 0.18);
      return { lat: p.lat, lng: p.lng, zoom: st.zoom, label: ev.lead.city, uf: ev.lead.state };
    }
  }
  const uf = typeof props.uf === "string" ? props.uf : null;
  if (uf) {
    const st = camOf(uf);
    if (st) {
      const p = jitter(st.lat, st.lng, ev.id, 0.22);
      return { lat: p.lat, lng: p.lng, zoom: st.zoom, label: st.name, uf };
    }
  }
  if (path.startsWith("/us")) {
    const p = jitter(US_CAM.lat, US_CAM.lng, ev.id, 2.4);
    return { lat: p.lat, lng: p.lng, zoom: US_CAM.zoom, label: "EUA" };
  }
  const home = jitter(BRAZIL_CAM.lat, BRAZIL_CAM.lng, ev.id, 3.6);
  return { lat: home.lat, lng: home.lng, zoom: 4.4, label: path === "/" || !path ? "LP" : path };
}
