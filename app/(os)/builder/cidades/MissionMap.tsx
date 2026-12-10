"use client";
// Mapa da missão: satélite 2D com troca de visão, busca, clique no estado/cidade e ponto do cadastro.
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import gsap from "gsap";
import { ArrowUpRight, ChevronLeft, Compass, Globe, Minus, Plus, Search, X } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { Chip, cx } from "@/components/ui";
import { boraId, dateTime, num } from "@/lib/format";
import { BRAZIL_CAM, WORLD_CAM, altitudeForZoom, foldPlace, stateCam, stateName, ufFromLabel } from "@/lib/geo/states";
import { loadMaps, mapsKey, type GMap, type GMaps } from "@/lib/maps";
import { OPS_MAP_STYLE } from "@/lib/maps-style";
import { useSetParam } from "@/components/builder/Filters";
import { cityPeople, type MapPerson } from "./actions";

export type MapCity = {
  slug: string; name: string; uf: string; approx: boolean;
  leads: number; founders: number; last7: number; pct: number; slots_left: number;
  lat: number | null; lng: number | null;
};
export type MapState = { uf: string; name: string; leads: number };

type Cam = { lat: number; lng: number; zoom: number; tilt: number; heading: number };
type Pin = { remove: () => void };
type MapView = "satellite" | "hybrid" | "roadmap" | "terrain" | "ops";
type GeoComp = { long_name: string; short_name: string; types: string[] };
type GeoResult = {
  address_components: GeoComp[];
  formatted_address: string;
  geometry: { location: { lat: () => number; lng: () => number } };
  types: string[];
};
type GeocoderApi = {
  geocode: (req: { location?: { lat: number; lng: number }; address?: string }) => Promise<{ results: GeoResult[] }>;
};
type SearchHit = {
  id: string;
  kind: "city" | "state" | "place";
  label: string;
  sub: string;
  uf?: string;
  citySlug?: string;
  lat: number;
  lng: number;
  zoom: number;
};
type FocusPlace = { lat: number; lng: number; label: string };

const VIEWS: { id: MapView; label: string }[] = [
  { id: "satellite", label: "Satélite" },
  { id: "hybrid", label: "Híbrido" },
  { id: "roadmap", label: "Mapa" },
  { id: "terrain", label: "Relevo" },
  { id: "ops", label: "Operação" },
];
const VIEW_KEY = "bora.os.map-view";

function camFor(uf?: string, city?: MapCity | null): Cam {
  if (city?.lat != null && city.lng != null) return { lat: city.lat, lng: city.lng, zoom: 13.2, tilt: 58, heading: 18 };
  const st = uf ? stateCam(uf) : undefined;
  if (st) return { ...st, tilt: 38, heading: -8 };
  return { ...BRAZIL_CAM };
}

function around(lat: number, lng: number, i: number, n: number) {
  const a = (i / Math.max(n, 1)) * Math.PI * 2 + 0.4;
  const r = 0.00045 + (i % 5) * 0.00018;
  return { lat: lat + Math.cos(a) * r, lng: lng + Math.sin(a) * r * 1.15 };
}

function applyView(map: GMap, view: MapView) {
  if (view === "ops") {
    map.setOptions({ mapTypeId: "roadmap", styles: OPS_MAP_STYLE, colorScheme: "DARK", backgroundColor: "#05080b" });
    return;
  }
  map.setOptions({
    mapTypeId: view,
    styles: [],
    colorScheme: "LIGHT",
    backgroundColor: view === "satellite" || view === "hybrid" ? "#000000" : "#d6d4d0",
  });
}

function readView(): MapView {
  if (typeof window === "undefined") return "satellite";
  const v = window.localStorage.getItem(VIEW_KEY);
  return VIEWS.some((x) => x.id === v) ? (v as MapView) : "satellite";
}

function placePeople(people: MapPerson[]) {
  const groups = new Map<string, MapPerson[]>();
  for (const p of people) {
    if (p.lat == null || p.lng == null) continue;
    const key = `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
    const cur = groups.get(key) ?? [];
    cur.push(p);
    groups.set(key, cur);
  }
  const out: { person: MapPerson; lat: number; lng: number }[] = [];
  for (const group of groups.values()) {
    group.forEach((person, i) => {
      const pos = group.length > 1 ? around(person.lat!, person.lng!, i, group.length) : { lat: person.lat!, lng: person.lng! };
      out.push({ person, ...pos });
    });
  }
  return out;
}

function scoreMatch(needle: string, hay: string) {
  if (!needle) return 0;
  if (hay === needle) return 100;
  if (hay.startsWith(needle)) return 80;
  if (hay.includes(needle)) return 50;
  return 0;
}

function localHits(q: string, cities: MapCity[], states: MapState[]): SearchHit[] {
  const needle = foldPlace(q);
  if (needle.length < 1) return [];
  const scored: { hit: SearchHit; score: number }[] = [];
  for (const s of states) {
    const cam = stateCam(s.uf);
    if (!cam) continue;
    const name = s.name || stateName(s.uf);
    const score = Math.max(scoreMatch(needle, foldPlace(s.uf)), scoreMatch(needle, foldPlace(name)));
    if (!score) continue;
    scored.push({
      score: score + Math.min(10, Math.sqrt(s.leads)),
      hit: {
        id: `state:${s.uf}`,
        kind: "state",
        label: name,
        sub: s.leads ? `${s.uf} · ${s.leads} pessoas` : s.uf,
        uf: s.uf,
        lat: cam.lat,
        lng: cam.lng,
        zoom: cam.zoom,
      },
    });
  }
  for (const c of cities) {
    const score = Math.max(scoreMatch(needle, foldPlace(c.name)), scoreMatch(needle, foldPlace(c.slug.replace(/-/g, " "))));
    if (!score) continue;
    const cam = stateCam(c.uf);
    scored.push({
      score: score + 5 + Math.min(12, Math.sqrt(c.leads)),
      hit: {
        id: `city:${c.slug}`,
        kind: "city",
        label: c.name,
        sub: `${c.uf} · ${c.leads} pessoas`,
        uf: c.uf,
        citySlug: c.slug,
        lat: c.lat ?? cam?.lat ?? BRAZIL_CAM.lat,
        lng: c.lng ?? cam?.lng ?? BRAZIL_CAM.lng,
        zoom: 13.2,
      },
    });
  }
  scored.sort((a, b) => b.score - a.score || a.hit.label.localeCompare(b.hit.label, "pt-BR"));
  const seen = new Set<string>();
  const out: SearchHit[] = [];
  for (const row of scored) {
    if (seen.has(row.hit.id)) continue;
    seen.add(row.hit.id);
    out.push(row.hit);
    if (out.length >= 8) break;
  }
  return out;
}

function zoomForTypes(types: string[], uf: string | null) {
  if (types.includes("country")) return 4.4;
  if (types.includes("administrative_area_level_1")) return stateCam(uf ?? "")?.zoom ?? 6.5;
  if (types.includes("administrative_area_level_2") || types.includes("locality")) return 12.8;
  if (types.includes("sublocality") || types.includes("neighborhood")) return 14.5;
  if (types.includes("route") || types.includes("street_address") || types.includes("premise")) return 16.2;
  return 13.5;
}

function hitsFromGeocode(results: GeoResult[], cities: MapCity[]): SearchHit[] {
  const out: SearchHit[] = [];
  const seen = new Set<string>();
  for (const r of results.slice(0, 6)) {
    const comps = r.address_components ?? [];
    const admin = comps.find((c) => c.types.includes("administrative_area_level_1"));
    const country = comps.find((c) => c.types.includes("country"));
    const foundUf = admin ? ufFromLabel(admin.short_name, admin.long_name, country?.short_name ?? country?.long_name) : null;
    const names = new Set(
      comps
        .filter((c) => c.types.some((t) => t === "locality" || t === "administrative_area_level_2" || t === "sublocality" || t === "sublocality_level_1"))
        .map((c) => foldPlace(c.long_name)),
    );
    const city = cities.find((c) => names.has(foldPlace(c.name)) && (!foundUf || c.uf === foundUf));
    const lat = r.geometry.location.lat();
    const lng = r.geometry.location.lng();
    if (city) {
      const id = `city:${city.slug}`;
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({
        id,
        kind: "city",
        label: city.name,
        sub: `${city.uf} · ${city.leads} pessoas · no ranking`,
        uf: city.uf,
        citySlug: city.slug,
        lat: city.lat ?? lat,
        lng: city.lng ?? lng,
        zoom: 13.2,
      });
      continue;
    }
    if (foundUf && r.types.includes("administrative_area_level_1")) {
      const id = `state:${foundUf}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const cam = stateCam(foundUf);
      out.push({
        id,
        kind: "state",
        label: stateName(foundUf),
        sub: foundUf,
        uf: foundUf,
        lat: cam?.lat ?? lat,
        lng: cam?.lng ?? lng,
        zoom: cam?.zoom ?? 6.5,
      });
      continue;
    }
    const id = `place:${lat.toFixed(4)},${lng.toFixed(4)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      kind: "place",
      label: r.formatted_address,
      sub: foundUf ? `Localização · ${foundUf}` : "Localização",
      uf: foundUf ?? undefined,
      lat,
      lng,
      zoom: zoomForTypes(r.types, foundUf),
    });
  }
  return out;
}

export function MissionMap({ cities, states, uf, citySlug, canPeople }: { cities: MapCity[]; states: MapState[]; uf?: string; citySlug?: string; canPeople: boolean }) {
  const setParam = useSetParam();
  const host = useRef<HTMLDivElement>(null);
  const map2d = useRef<GMap | null>(null);
  const gmaps = useRef<GMaps | null>(null);
  const pins = useRef<Pin[]>([]);
  const tween = useRef<gsap.core.Tween | null>(null);
  const cam = useRef<Cam>({ ...WORLD_CAM });
  const geocoder = useRef<GeocoderApi | null>(null);
  const clickLock = useRef(false);
  const searchBox = useRef<HTMLInputElement>(null);
  const ctx = useRef({ cities, uf, citySlug, setParam });

  const [mode, setMode] = useState<"boot" | "2d" | "off">("boot");
  const [why, setWhy] = useState("");
  const [hud, setHud] = useState<Cam>({ ...WORLD_CAM });
  const [view, setView] = useState<MapView>("satellite");
  const [people, setPeople] = useState<MapPerson[] | null>(null);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [activeHit, setActiveHit] = useState(0);
  const [focus, setFocus] = useState<FocusPlace | null>(null);

  const selectedCity = cities.find((c) => c.slug === citySlug) ?? null;
  const selectedUf = uf || selectedCity?.uf;
  const citiesInUf = useMemo(() => cities.filter((c) => !selectedUf || c.uf === selectedUf), [cities, selectedUf]);
  const liveStates = useMemo(() => {
    const byUf = new Map(states.map((s) => [s.uf, s]));
    for (const c of cities) {
      const cur = byUf.get(c.uf) ?? { uf: c.uf, name: stateName(c.uf), leads: 0 };
      byUf.set(c.uf, cur);
    }
    return [...byUf.values()].sort((a, b) => b.leads - a.leads || a.name.localeCompare(b.name, "pt-BR"));
  }, [states, cities]);
  const placed = useMemo(() => (people ? placePeople(people) : []), [people]);
  const pickedPerson = people?.find((p) => p.id === picked) ?? null;
  const pickedSpot = placed.find((p) => p.person.id === picked) ?? null;
  ctx.current = { cities, uf: selectedUf, citySlug, setParam };

  const fly2d = (next: Cam, duration = 1.7) => {
    const map = map2d.current;
    if (!map) return;
    tween.current?.kill();
    const from = { ...cam.current };
    tween.current = gsap.to(from, {
      lat: next.lat, lng: next.lng, zoom: next.zoom, tilt: next.tilt, heading: next.heading,
      duration, ease: "power3.inOut",
      onUpdate: () => {
        cam.current = { lat: from.lat, lng: from.lng, zoom: from.zoom, tilt: from.tilt, heading: from.heading };
        map.moveCamera({ center: { lat: from.lat, lng: from.lng }, zoom: from.zoom, tilt: from.tilt, heading: from.heading });
        setHud({ ...cam.current });
      },
    });
  };

  const fly = (next: Cam, duration?: number) => fly2d(next, duration);

  const changeView = (next: MapView) => {
    setView(next);
    try { localStorage.setItem(VIEW_KEY, next); } catch { /* privado */ }
    if (map2d.current) applyView(map2d.current, next);
  };

  const zoomBy = (d: number) => {
    const map = map2d.current;
    if (!map) return;
    const z = map.getZoom() ?? cam.current.zoom;
    map.setZoom(Math.min(19, Math.max(2, z + d)));
  };

  const clearPins = () => {
    for (const p of pins.current) p.remove();
    pins.current = [];
  };

  const pickPerson = (id: string) => {
    setPicked(id);
    setFocus(null);
    const spot = placed.find((p) => p.person.id === id);
    if (spot) fly({ lat: spot.lat, lng: spot.lng, zoom: 16.2, tilt: 48, heading: cam.current.heading }, 0.9);
  };

  const goToHit = (hit: SearchHit) => {
    setPicked(null);
    setQuery(hit.label);
    setSearchOpen(false);
    setHits([]);
    if (hit.kind === "city" && hit.uf && hit.citySlug) {
      setFocus(null);
      setParam({ uf: hit.uf, cidade: hit.citySlug });
      return;
    }
    if (hit.kind === "state" && hit.uf) {
      setFocus(null);
      setParam({ uf: hit.uf, cidade: null });
      return;
    }
    setFocus({ lat: hit.lat, lng: hit.lng, label: hit.label });
    if (hit.uf) setParam({ uf: hit.uf, cidade: null });
    fly({ lat: hit.lat, lng: hit.lng, zoom: hit.zoom, tilt: hit.zoom >= 12 ? 48 : 28, heading: -8 }, 1.15);
  };

  const draw2dPins = (maps: GMaps, map: GMap) => {
    clearPins();
    const Overlay = maps.OverlayView;
    const make = (lat: number, lng: number, html: string, onClick: () => void, z: number): Pin => {
      class PinOverlay extends Overlay {
        el: HTMLDivElement | null = null;
        onAdd() {
          const el = document.createElement("div");
          el.innerHTML = html;
          el.style.cssText = "position:absolute;transform:translate(-50%,-100%);cursor:pointer;z-index:" + z;
          el.addEventListener("click", (e) => { e.stopPropagation(); onClick(); });
          Overlay.preventMapHitsAndGesturesFrom?.(el);
          this.el = el;
          this.getPanes()?.overlayMouseTarget.appendChild(el);
        }
        draw() {
          const p = this.getProjection()?.fromLatLngToDivPixel(new maps.LatLng(lat, lng));
          if (p && this.el) { this.el.style.left = p.x + "px"; this.el.style.top = p.y + "px"; }
        }
        onRemove() { this.el?.remove(); this.el = null; }
      }
      const pin = new PinOverlay();
      pin.setMap(map);
      return { remove: () => pin.setMap(null) };
    };

    if (selectedCity && placed.length) {
      placed.forEach(({ person: p, lat, lng }, i) => {
        const name = p.anonymized ? "Anonimizado" : `${p.first_name} ${p.last_name}`;
        const src = p.photo_url ? p.photo_url.replace(/"/g, "") : "";
        const safe = name.replace(/[<>&"]/g, "");
        const on = picked === p.id;
        const ring = on ? "#fff" : "#CEFF00";
        const face = src
          ? `<img src="${src}" alt="" width="36" height="36" style="width:36px;height:36px;border-radius:999px;object-fit:cover;border:2px solid ${ring};box-shadow:0 0 16px #CEFF0088;transform:${on ? "scale(1.15)" : "none"}"/>`
          : `<span style="display:grid;place-items:center;width:36px;height:36px;border-radius:999px;background:#111;border:2px solid ${ring};color:#CEFF00;font:600 10px ui-monospace">${safe.slice(0, 1)}</span>`;
        const tag = p.source === "gps" ? "GPS" : p.source === "cep" ? "CEP" : "";
        pins.current.push(make(lat, lng, `<div title="${safe} · ${tag}">${face}</div>`, () => pickPerson(p.id), 40 + i));
      });
    } else if (selectedUf) {
      for (const c of citiesInUf) {
        if (c.lat == null || c.lng == null) continue;
        const on = selectedCity?.slug === c.slug;
        const html = `<div style="display:flex;flex-direction:column;align-items:center;gap:4px"><span style="width:${on ? 16 : 12}px;height:${on ? 16 : 12}px;border-radius:999px;background:#CEFF00;box-shadow:0 0 18px #CEFF00"></span><span style="padding:2px 6px;border-radius:4px;background:#000c;color:#fff;font:600 10px ui-sans-serif;white-space:nowrap">${c.name} · ${c.leads}</span></div>`;
        pins.current.push(make(c.lat, c.lng, html, () => setParam({ uf: c.uf, cidade: c.slug }), 20));
      }
    } else {
      for (const s of liveStates) {
        if (!s.leads) continue;
        const st = stateCam(s.uf);
        const city = cities.find((c) => c.uf === s.uf && c.lat != null);
        const lat = city?.lat ?? st?.lat;
        const lng = city?.lng ?? st?.lng;
        if (lat == null || lng == null) continue;
        const size = 10 + Math.min(18, Math.sqrt(s.leads) * 2.4);
        const html = `<div style="display:flex;flex-direction:column;align-items:center;gap:4px"><span style="width:${size}px;height:${size}px;border-radius:999px;background:#CEFF00;box-shadow:0 0 22px #CEFF00aa;opacity:.92"></span><span style="padding:2px 6px;border-radius:4px;background:#000c;color:#CEFF00;font:700 10px ui-monospace;letter-spacing:.08em">${s.uf} · ${s.leads}</span></div>`;
        pins.current.push(make(lat, lng, html, () => setParam({ uf: s.uf, cidade: null }), 10));
      }
    }

    if (focus) {
      const safe = focus.label.replace(/[<>&"]/g, "");
      const html = `<div style="display:flex;flex-direction:column;align-items:center;gap:4px"><span style="width:14px;height:14px;border-radius:999px;background:#fff;border:2px solid #CEFF00;box-shadow:0 0 18px #CEFF00"></span><span style="max-width:220px;padding:2px 6px;border-radius:4px;background:#000c;color:#CEFF00;font:600 10px ui-sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${safe}</span></div>`;
      pins.current.push(make(focus.lat, focus.lng, html, () => fly({ lat: focus.lat, lng: focus.lng, zoom: Math.max(cam.current.zoom, 14), tilt: 48, heading: cam.current.heading }, 0.7), 80));
    }
  };

  const onMapClick = async (lat: number, lng: number) => {
    if (clickLock.current || !geocoder.current) return;
    clickLock.current = true;
    try {
      const { results } = await geocoder.current.geocode({ location: { lat, lng } });
      const comps = results[0]?.address_components ?? [];
      const admin = comps.find((c) => c.types.includes("administrative_area_level_1"));
      const country = comps.find((c) => c.types.includes("country"));
      const foundUf = admin ? ufFromLabel(admin.short_name, admin.long_name, country?.short_name ?? country?.long_name) : null;
      const names = new Set(
        comps
          .filter((c) => c.types.some((t) => t === "locality" || t === "administrative_area_level_2" || t === "sublocality" || t === "sublocality_level_1"))
          .map((c) => foldPlace(c.long_name)),
      );
      const { cities: all, uf: curUf, citySlug: curCity, setParam: set } = ctx.current;
      const hitCity = all.find((c) => names.has(foldPlace(c.name)) && (!foundUf || c.uf === foundUf));
      if (hitCity && hitCity.slug !== curCity) {
        setPicked(null);
        setFocus(null);
        set({ uf: hitCity.uf, cidade: hitCity.slug });
        return;
      }
      if (foundUf && foundUf !== curUf) {
        setPicked(null);
        setFocus(null);
        set({ uf: foundUf, cidade: null });
      }
    } catch {
      /* geocoder indisponível: os pins e a lista continuam */
    } finally {
      clickLock.current = false;
    }
  };

  useEffect(() => {
    let alive = true;
    const el = host.current;
    if (!el) return;
    const off: Array<{ remove: () => void }> = [];
    (async () => {
      if (!mapsKey()) { setMode("off"); setWhy("Falta a chave NEXT_PUBLIC_GOOGLE_MAPS_API_KEY."); return; }
      try {
        const maps = await loadMaps();
        if (!alive || !el) return;
        gmaps.current = maps;
        const start = camFor(selectedUf, selectedCity);
        cam.current = { ...WORLD_CAM };
        const firstView = readView();
        setView(firstView);
        const map = new maps.Map(el, {
          center: { lat: WORLD_CAM.lat, lng: WORLD_CAM.lng },
          zoom: WORLD_CAM.zoom, tilt: WORLD_CAM.tilt, heading: WORLD_CAM.heading,
          mapTypeId: firstView === "ops" ? "roadmap" : firstView,
          backgroundColor: "#000000",
          disableDefaultUI: true, clickableIcons: false, isFractionalZoomEnabled: true,
          gestureHandling: "greedy", minZoom: 2, maxZoom: 19,
        });
        applyView(map, firstView);
        map2d.current = map;
        setMode("2d");
        try {
          const lib = await maps.importLibrary("geocoding") as { Geocoder: new () => NonNullable<typeof geocoder.current> };
          if (alive) geocoder.current = new lib.Geocoder();
        } catch {
          geocoder.current = null;
        }
        off.push(map.addListener("click", (...args: unknown[]) => {
          const raw = args[0] as { latLng?: { lat: () => number; lng: () => number } };
          const ll = raw?.latLng;
          if (!ll) return;
          void onMapClick(ll.lat(), ll.lng());
        }));
        off.push(map.addListener("idle", () => {
          const c = map.getCenter();
          cam.current = {
            lat: c?.lat() ?? cam.current.lat,
            lng: c?.lng() ?? cam.current.lng,
            zoom: map.getZoom() ?? cam.current.zoom,
            tilt: map.getTilt() ?? cam.current.tilt,
            heading: map.getHeading() ?? cam.current.heading,
          };
          setHud({ ...cam.current });
        }));
        maps.event.addListenerOnce(map, "tilesloaded", () => { if (alive) fly2d(start, 2.1); });
      } catch (e) {
        if (alive) { setMode("off"); setWhy((e as Error).message); }
      }
    })();
    return () => {
      alive = false;
      tween.current?.kill();
      for (const l of off) l.remove();
      clearPins();
      map2d.current = null;
    };
    // Montagem única do globo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (mode === "2d") fly(camFor(selectedUf, selectedCity));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, selectedUf, selectedCity?.slug]);

  useEffect(() => {
    if (mode === "2d" && gmaps.current && map2d.current) draw2dPins(gmaps.current, map2d.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, selectedUf, selectedCity?.slug, people, picked, focus]);

  useEffect(() => {
    if (!selectedCity || !canPeople) { setPeople(null); setTotal(0); setPicked(null); return; }
    let alive = true;
    setBusy(true);
    setPicked(null);
    cityPeople(selectedCity.slug).then((r) => {
      if (!alive) return;
      setBusy(false);
      if (!r.ok) { setPeople([]); setTotal(0); return; }
      setPeople(r.data!.people);
      setTotal(r.data!.total);
    });
    return () => { alive = false; };
  }, [selectedCity?.slug, canPeople]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setHits([]);
      setSearching(false);
      setActiveHit(0);
      return;
    }
    const local = localHits(q, cities, liveStates);
    setHits(local);
    setActiveHit(0);
    let alive = true;
    setSearching(true);
    const t = window.setTimeout(async () => {
      try {
        if (!geocoder.current) {
          if (alive) setSearching(false);
          return;
        }
        const { results } = await geocoder.current.geocode({ address: q });
        if (!alive) return;
        const remote = hitsFromGeocode(results, cities);
        const seen = new Set(local.map((h) => h.id));
        setHits([...local, ...remote.filter((h) => !seen.has(h.id))].slice(0, 10));
      } catch {
        /* local já basta */
      } finally {
        if (alive) setSearching(false);
      }
    }, 280);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [query, cities, liveStates]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        searchBox.current?.focus();
        setSearchOpen(true);
        return;
      }
      if (e.key !== "Escape") return;
      if (searchOpen || query) {
        setSearchOpen(false);
        setQuery("");
        setHits([]);
        searchBox.current?.blur();
        return;
      }
      if (focus) { setFocus(null); return; }
      if (picked) setPicked(null);
      else if (selectedCity) setParam({ cidade: null });
      else if (selectedUf) setParam({ uf: null, cidade: null });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picked, selectedCity, selectedUf, setParam, searchOpen, query, focus]);

  const crumb = selectedCity
    ? ["Órbita", selectedCity.uf.startsWith("US-") ? "EUA" : "Brasil", stateName(selectedCity.uf), selectedCity.name]
    : selectedUf
      ? ["Órbita", selectedUf.startsWith("US-") ? "EUA" : "Brasil", stateName(selectedUf)]
      : ["Órbita", "América"];

  const hint = focus
    ? "Resultado da busca no mapa"
    : selectedCity
      ? "Clique na pessoa para ver o ponto do cadastro"
      : selectedUf
        ? "Clique na cidade no mapa ou na lista"
        : "Busque ou clique no estado";

  const kindLabel = (kind: SearchHit["kind"]) => (kind === "city" ? "Cidade" : kind === "state" ? "Estado" : "Local");

  return (
    <section className="overflow-hidden rounded-md border border-line bg-black">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-2.5">
        <div className="min-w-0">
          <p className="eyebrow text-[#CEFF00]">Missão · ranking ao vivo</p>
          <p className="mt-0.5 truncate font-mono text-[11px] uppercase tracking-[0.14em] text-white/70">{crumb.join("  /  ")}</p>
        </div>
        <div className="relative min-w-[min(100%,280px)] flex-1 max-w-md">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-white/40" />
          <input
            ref={searchBox}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setSearchOpen(true); }}
            onFocus={() => setSearchOpen(true)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setActiveHit((i) => Math.min(hits.length - 1, i + 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setActiveHit((i) => Math.max(0, i - 1)); }
              if (e.key === "Enter" && hits[activeHit]) { e.preventDefault(); goToHit(hits[activeHit]); }
              if (e.key === "Escape") { e.preventDefault(); setSearchOpen(false); setQuery(""); setHits([]); (e.target as HTMLInputElement).blur(); }
            }}
            placeholder="Buscar cidade, estado ou lugar"
            aria-label="Buscar cidade, estado ou localização no mapa"
            className="h-9 w-full rounded-sm border border-white/15 bg-black/40 pl-8 pr-8 text-[13px] text-white placeholder:text-white/35 focus:border-[#CEFF00]/60 focus:outline-none"
          />
          {query ? (
            <button type="button" onClick={() => { setQuery(""); setHits([]); setFocus(null); searchBox.current?.focus(); }}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-white/45 hover:text-white" aria-label="Limpar busca">
              <X size={14} />
            </button>
          ) : (
            <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 font-mono text-[10px] text-white/25">/</span>
          )}
          {searchOpen && query.trim().length >= 2 && (
            <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-20 overflow-hidden rounded-sm border border-white/15 bg-[#0a0a0b] shadow-xl">
              {searching && !hits.length && <p className="px-3 py-2.5 font-mono text-[11px] text-[#CEFF00]">Procurando…</p>}
              {!searching && !hits.length && <p className="px-3 py-2.5 text-[12.5px] text-white/55">Nada encontrado. Tente outra cidade, UF ou endereço.</p>}
              <ul role="listbox">
                {hits.map((hit, i) => (
                  <li key={hit.id}>
                    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => goToHit(hit)}
                      className={cx("flex w-full items-start gap-2 px-3 py-2 text-left hover:bg-white/5", i === activeHit && "bg-white/8")}>
                      <span className="mt-0.5 w-14 shrink-0 font-mono text-[10px] uppercase tracking-[0.08em] text-[#CEFF00]">{kindLabel(hit.kind)}</span>
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] text-white">{hit.label}</span>
                        <span className="block truncate font-mono text-[11px] text-white/45">{hit.sub}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          {(selectedUf || selectedCity) && (
            <button type="button" onClick={() => { setPicked(null); setFocus(null); selectedCity ? setParam({ cidade: null }) : setParam({ uf: null, cidade: null }); }}
              className="press inline-flex h-8 items-center gap-1 rounded-sm border border-white/15 px-2 text-[12px] text-white/80 hover:bg-white/5">
              <ChevronLeft size={14} />Voltar
            </button>
          )}
          <button type="button" onClick={() => { setPicked(null); setFocus(null); setParam({ uf: null, cidade: null }); fly({ ...WORLD_CAM }); }}
            className="press grid h-8 w-8 place-items-center rounded-sm border border-white/15 text-[#CEFF00] hover:bg-white/5" title="Visão global" aria-label="Visão global">
            <Globe size={15} />
          </button>
        </div>
      </header>

      <div className="relative grid min-h-[520px] lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="relative min-h-[520px] h-[min(68vh,760px)]">
          <div ref={host} className="absolute inset-0 bg-black" />
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_42%,#000_100%)]" />
          {mode === "boot" && <p className="absolute inset-0 grid place-items-center font-mono text-[11px] uppercase tracking-[0.18em] text-[#CEFF00]">Alçando órbita…</p>}
          {mode === "off" && <p className="absolute inset-0 grid place-items-center px-6 text-center text-[13px] text-white/70">{why || "Mapa indisponível."}</p>}

          <div className="pointer-events-none absolute left-3 top-3 max-w-[70%] rounded-sm border border-[#CEFF00]/30 bg-black/55 px-2 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#CEFF00]">
            <p className="flex items-center gap-1.5"><Compass size={11} />{hud.lat.toFixed(3)}° · {hud.lng.toFixed(3)}°</p>
            <p className="mt-0.5 text-white/55">alt {num(altitudeForZoom(hud.zoom))} m · tilt {Math.round(hud.tilt)}°</p>
            <p className="mt-0.5 normal-case tracking-normal text-white/45">{hint}</p>
          </div>

          <div className="absolute right-3 top-3 flex max-w-[58%] flex-wrap justify-end gap-1">
            {VIEWS.map((v) => (
              <button key={v.id} type="button" onClick={() => changeView(v.id)}
                className={cx("press h-7 rounded-sm border px-2 font-mono text-[10px] uppercase tracking-[0.08em]",
                  view === v.id ? "border-[#CEFF00] bg-[#CEFF00] text-black" : "border-white/15 bg-black/60 text-white/80 hover:border-[#CEFF00]/60")}>
                {v.label}
              </button>
            ))}
          </div>

          <div className="absolute right-3 top-24 flex flex-col gap-1">
            <button type="button" onClick={() => zoomBy(1)} className="press grid h-8 w-8 place-items-center border border-white/15 bg-black/60 text-white/80 hover:border-[#CEFF00]/60" aria-label="Aproximar"><Plus size={14} /></button>
            <button type="button" onClick={() => zoomBy(-1)} className="press grid h-8 w-8 place-items-center border border-white/15 bg-black/60 text-white/80 hover:border-[#CEFF00]/60" aria-label="Afastar"><Minus size={14} /></button>
          </div>

          {pickedPerson && pickedSpot && (
            <div className="absolute bottom-12 left-3 max-w-[min(100%-1.5rem,320px)] rounded-sm border border-[#CEFF00]/35 bg-black/80 px-3 py-2 text-white">
              <p className="truncate text-[13px] font-semibold">{pickedPerson.anonymized ? "Anonimizado" : `${pickedPerson.first_name} ${pickedPerson.last_name}`}</p>
              <p className="mono mt-0.5 text-[11px] text-white/55">{boraId(pickedPerson.bora_number)} · {dateTime(pickedPerson.created_at)}</p>
              <p className="mono mt-1 text-[11px] text-[#CEFF00]">
                {pickedSpot.lat.toFixed(5)}° · {pickedSpot.lng.toFixed(5)}°
                {pickedPerson.source === "gps" ? " · GPS no momento" : pickedPerson.source === "cep" ? " · CEP da cidade" : ""}
              </p>
              <Link href={`/builder/cadastros?id=${pickedPerson.id}`} className="mt-1 inline-flex items-center gap-1 text-[12px] text-white/80 hover:text-[#CEFF00]">
                Abrir ficha <ArrowUpRight size={12} />
              </Link>
            </div>
          )}

          <div className="absolute bottom-3 left-3 right-3 flex flex-wrap gap-1 pointer-events-auto">
            {liveStates.filter((s) => s.leads > 0).map((s) => (
              <button key={s.uf} type="button" onClick={() => { setPicked(null); setParam({ uf: s.uf, cidade: null }); }}
                className={cx("press h-7 rounded-sm border px-2 font-mono text-[10px] uppercase tracking-[0.08em]",
                  selectedUf === s.uf ? "border-[#CEFF00] bg-[#CEFF00] text-black" : "border-white/15 bg-black/60 text-white/80 hover:border-[#CEFF00]/60")}>
                {s.uf} {s.leads}
              </button>
            ))}
          </div>
        </div>

        <aside className="border-t border-white/10 bg-[#070708] lg:border-l lg:border-t-0">
          <div className="border-b border-white/10 px-3 py-2">
            <p className="eyebrow text-white/50">{selectedCity ? "Cadastros no ponto" : selectedUf ? "Cidades do estado" : "Estados com sinal"}</p>
            <h3 className="mt-0.5 text-[13.5px] font-semibold text-white">
              {selectedCity ? selectedCity.name : selectedUf ? stateName(selectedUf) : `${liveStates.filter((s) => s.leads).length} estados`}
            </h3>
          </div>
          <div className="max-h-[min(68vh,760px)] overflow-y-auto">
            {selectedCity ? (
              <div className="p-2">
                <div className="mb-2 flex flex-wrap gap-1 px-1">
                  <Chip tone="signal">{num(selectedCity.leads)} pessoas</Chip>
                  {selectedCity.last7 > 0 && <Chip>+{num(selectedCity.last7)} em 7d</Chip>}
                  {selectedCity.founders > 0 && <Chip tone="outline">{num(selectedCity.founders)} fundadores</Chip>}
                  {selectedCity.approx && <Chip tone="outline">local aprox.</Chip>}
                </div>
                {!canPeople && <p className="px-2 py-3 text-[12.5px] text-white/55">Seu acesso vê o mapa, mas não a lista de cadastros.</p>}
                {canPeople && busy && <p className="px-2 py-3 font-mono text-[11px] text-[#CEFF00]">Lendo a superfície…</p>}
                {canPeople && people && !people.length && <p className="px-2 py-3 text-[12.5px] text-white/55">Nenhum cadastro visível nesta cidade.</p>}
                {canPeople && people?.map((p) => {
                  const name = p.anonymized ? "Anonimizado" : `${p.first_name} ${p.last_name}`;
                  const where = p.source === "gps" ? "GPS no momento" : p.source === "cep" ? "CEP da cidade" : "sem coordenada";
                  return (
                    <div key={p.id} className={cx("flex items-center gap-1 rounded-sm", picked === p.id && "bg-white/8")}>
                      <button type="button" onClick={() => pickPerson(p.id)}
                        className="press flex min-w-0 flex-1 items-center gap-2.5 px-2 py-2 text-left hover:bg-white/5">
                        <Avatar url={p.photo_url} name={name} size={36} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] text-white">{name}</span>
                          <span className="mono text-[11px] text-white/45">{boraId(p.bora_number)} · {where}</span>
                        </span>
                      </button>
                      <Link href={`/builder/cadastros?id=${p.id}`} className="press mr-1 grid h-8 w-8 place-items-center text-white/50 hover:text-[#CEFF00]" title="Abrir ficha" aria-label={`Abrir ficha de ${name}`}>
                        <ArrowUpRight size={14} />
                      </Link>
                    </div>
                  );
                })}
                {canPeople && total > (people?.length ?? 0) && (
                  <Link href={`/builder/cadastros?uf=${selectedCity.uf}`} className="mt-1 block px-2 py-2 text-[12px] text-[#CEFF00] hover:underline">
                    Ver os {num(total)} em Cadastros
                  </Link>
                )}
              </div>
            ) : (
              <ul>
                {selectedUf
                  ? citiesInUf.map((city) => (
                    <li key={city.slug}>
                      <button type="button" onClick={() => setParam({ uf: city.uf, cidade: city.slug })}
                        className={cx("press flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-white/5", citySlug === city.slug && "bg-white/5")}>
                        <span>
                          <span className="block text-[13px] text-white">{city.name}</span>
                          <span className="mono text-[10px] uppercase tracking-[0.08em] text-white/40">{city.uf}{city.lat == null ? " · sem coordenada" : ""}</span>
                        </span>
                        <span className="mono text-[12px] text-[#CEFF00]">{num(city.leads)}</span>
                      </button>
                    </li>
                  ))
                  : liveStates.filter((s) => s.leads > 0).map((state) => (
                    <li key={state.uf}>
                      <button type="button" onClick={() => setParam({ uf: state.uf, cidade: null })}
                        className="press flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-white/5">
                        <span>
                          <span className="block text-[13px] text-white">{stateName(state.uf)}</span>
                          <span className="mono text-[10px] uppercase tracking-[0.08em] text-white/40">{state.uf}</span>
                        </span>
                        <span className="mono text-[12px] text-[#CEFF00]">{num(state.leads)}</span>
                      </button>
                    </li>
                  ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}
