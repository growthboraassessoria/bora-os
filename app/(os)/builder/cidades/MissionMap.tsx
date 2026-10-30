"use client";
// Mapa da missão: satélite global, clique no estado, na cidade e no cadastro.
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import gsap from "gsap";
import { Globe, ChevronLeft, Compass } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { Chip, cx } from "@/components/ui";
import { boraId, num } from "@/lib/format";
import { BRAZIL_CAM, STATE_CAM, WORLD_CAM, altitudeForZoom, stateName } from "@/lib/geo/states";
import { loadMaps, loadMaps3d, mapsKey, type GMap, type GMaps } from "@/lib/maps";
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

const RANGE: Record<"world" | "country" | "state" | "city" | "street", number> = {
  world: 5_200_000,
  country: 2_600_000,
  state: 420_000,
  city: 12_000,
  street: 1_800,
};

function camFor(uf?: string, city?: MapCity | null): Cam {
  if (city?.lat != null && city.lng != null) return { lat: city.lat, lng: city.lng, zoom: 13.2, tilt: 58, heading: 18 };
  if (uf && STATE_CAM[uf]) return { ...STATE_CAM[uf], tilt: 38, heading: -8 };
  return { ...BRAZIL_CAM };
}

function around(lat: number, lng: number, i: number, n: number) {
  const a = (i / Math.max(n, 1)) * Math.PI * 2 + 0.4;
  const r = 0.0024 + (i % 4) * 0.0007;
  return { lat: lat + Math.cos(a) * r, lng: lng + Math.sin(a) * r * 1.15 };
}

export function MissionMap({ cities, states, uf, citySlug, canPeople }: { cities: MapCity[]; states: MapState[]; uf?: string; citySlug?: string; canPeople: boolean }) {
  const setParam = useSetParam();
  const host = useRef<HTMLDivElement>(null);
  const map2d = useRef<GMap | null>(null);
  const map3d = useRef<{ flyCameraTo: (o: Record<string, unknown>) => void; append: (n: Node) => void; replaceChildren: () => void; remove: () => void } | null>(null);
  const gmaps = useRef<GMaps | null>(null);
  const pins = useRef<Pin[]>([]);
  const tween = useRef<gsap.core.Tween | null>(null);
  const cam = useRef<Cam>({ ...WORLD_CAM });

  const [mode, setMode] = useState<"boot" | "3d" | "2d" | "off">("boot");
  const [why, setWhy] = useState("");
  const [hud, setHud] = useState<Cam>({ ...WORLD_CAM });
  const [people, setPeople] = useState<MapPerson[] | null>(null);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);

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
    map.setOptions({ mapTypeId: next.zoom >= 11 ? "hybrid" : "satellite" });
  };

  const fly3d = (next: Cam, duration = 1700) => {
    const map = map3d.current;
    if (!map) return;
    const range = next.zoom >= 12 ? RANGE.city : next.zoom >= 6 ? RANGE.state : next.zoom >= 4.3 ? RANGE.country : RANGE.world;
    map.flyCameraTo({
      endCamera: { center: { lat: next.lat, lng: next.lng, altitude: 0 }, range, tilt: next.tilt, heading: next.heading },
      durationMillis: duration,
    });
    cam.current = next;
    setHud(next);
  };

  const fly = (next: Cam) => (mode === "3d" ? fly3d(next) : fly2d(next));

  const clearPins = () => {
    for (const p of pins.current) p.remove();
    pins.current = [];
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

    if (selectedCity?.lat != null && selectedCity.lng != null && people) {
      people.forEach((p, i) => {
        const pos = around(selectedCity.lat!, selectedCity.lng!, i, people.length);
        const name = p.anonymized ? "Anonimizado" : `${p.first_name} ${p.last_name}`;
        const src = p.photo_url ? p.photo_url.replace(/"/g, "") : "";
        const safe = name.replace(/[<>&"]/g, "");
        const face = src
          ? `<img src="${src}" alt="" width="36" height="36" style="width:36px;height:36px;border-radius:999px;object-cover;border:2px solid #CEFF00;box-shadow:0 0 16px #CEFF0088"/>`
          : `<span style="display:grid;place-items:center;width:36px;height:36px;border-radius:999px;background:#111;border:2px solid #CEFF00;color:#CEFF00;font:600 10px ui-monospace">${safe.slice(0, 1)}</span>`;
        pins.current.push(make(pos.lat, pos.lng, `<div title="${safe}">${face}</div>`, () => { window.location.href = `/builder/cadastros?id=${p.id}`; }, 40 + i));
      });
      return;
    }

    if (selectedUf) {
      for (const c of citiesInUf) {
        if (c.lat == null || c.lng == null) continue;
        const html = `<div style="display:flex;flex-direction:column;align-items:center;gap:4px"><span style="width:12px;height:12px;border-radius:999px;background:#CEFF00;box-shadow:0 0 18px #CEFF00"></span><span style="padding:2px 6px;border-radius:4px;background:#000c;color:#fff;font:600 10px ui-sans-serif;white-space:nowrap">${c.name} · ${c.leads}</span></div>`;
        pins.current.push(make(c.lat, c.lng, html, () => setParam({ uf: c.uf, cidade: c.slug }), 20));
      }
      return;
    }

    for (const s of liveStates) {
      if (!s.leads) continue;
      const st = STATE_CAM[s.uf];
      const city = cities.find((c) => c.uf === s.uf && c.lat != null);
      const lat = city?.lat ?? st?.lat;
      const lng = city?.lng ?? st?.lng;
      if (lat == null || lng == null) continue;
      const size = 10 + Math.min(18, Math.sqrt(s.leads) * 2.4);
      const html = `<div style="display:flex;flex-direction:column;align-items:center;gap:4px"><span style="width:${size}px;height:${size}px;border-radius:999px;background:#CEFF00;box-shadow:0 0 22px #CEFF00aa;opacity:.92"></span><span style="padding:2px 6px;border-radius:4px;background:#000c;color:#CEFF00;font:700 10px ui-monospace;letter-spacing:.08em">${s.uf} · ${s.leads}</span></div>`;
      pins.current.push(make(lat, lng, html, () => setParam({ uf: s.uf, cidade: null }), 10));
    }
  };

  const draw3dPins = (lib: Record<string, unknown>) => {
    const map = map3d.current;
    if (!map) return;
    clearPins();
    const Marker = lib.Marker3DInteractiveElement as { new (o: Record<string, unknown>): HTMLElement & { addEventListener: (n: string, fn: () => void) => void } };
    if (!Marker) return;
    const add = (lat: number, lng: number, label: string, onClick: () => void, altitude = 40) => {
      const m = new Marker({ position: { lat, lng, altitude }, label, altitudeMode: "RELATIVE_TO_GROUND" });
      m.addEventListener("gmp-click", onClick);
      map.append(m);
      pins.current.push({ remove: () => m.remove() });
    };
    if (selectedCity?.lat != null && selectedCity.lng != null && people) {
      people.forEach((p, i) => {
        const pos = around(selectedCity.lat!, selectedCity.lng!, i, people.length);
        const name = p.anonymized ? "Anonimizado" : `${p.first_name} ${p.last_name}`;
        add(pos.lat, pos.lng, name, () => { window.location.href = `/builder/cadastros?id=${p.id}`; }, 30 + (i % 5) * 8);
      });
      return;
    }
    if (selectedUf) {
      for (const c of citiesInUf) {
        if (c.lat == null || c.lng == null) continue;
        add(c.lat, c.lng, `${c.name} · ${c.leads}`, () => setParam({ uf: c.uf, cidade: c.slug }), 80);
      }
      return;
    }
    for (const s of liveStates) {
      if (!s.leads) continue;
      const st = STATE_CAM[s.uf];
      const city = cities.find((c) => c.uf === s.uf && c.lat != null);
      const lat = city?.lat ?? st?.lat;
      const lng = city?.lng ?? st?.lng;
      if (lat == null || lng == null) continue;
      add(lat, lng, `${s.uf} · ${s.leads}`, () => setParam({ uf: s.uf, cidade: null }), 1200);
    }
  };

  useEffect(() => {
    let alive = true;
    const el = host.current;
    if (!el) return;
    (async () => {
      if (!mapsKey()) { setMode("off"); setWhy("Falta a chave NEXT_PUBLIC_GOOGLE_MAPS_API_KEY."); return; }
      try {
        const lib3d = await loadMaps3d();
        const Map3D = lib3d?.Map3DElement as { new (o: Record<string, unknown>): HTMLElement & { flyCameraTo: (o: Record<string, unknown>) => void; append: (n: Node) => void; replaceChildren: () => void } } | undefined;
        if (alive && Map3D && el) {
          const start = camFor(selectedUf, selectedCity);
          const node = new Map3D({
            center: { lat: WORLD_CAM.lat, lng: WORLD_CAM.lng, altitude: 0 },
            heading: WORLD_CAM.heading, tilt: WORLD_CAM.tilt, range: RANGE.world,
            mode: "SATELLITE",
          });
          node.style.cssText = "width:100%;height:100%;display:block;background:#000";
          el.replaceChildren(node);
          map3d.current = node;
          setMode("3d");
          requestAnimationFrame(() => { if (alive) fly3d(start, 2200); });
          return;
        }
      } catch {
        // Satélite 2D continua sendo a visão da missão.
      }
      try {
        const maps = await loadMaps();
        if (!alive || !el) return;
        gmaps.current = maps;
        const start = camFor(selectedUf, selectedCity);
        cam.current = { ...WORLD_CAM };
        const map = new maps.Map(el, {
          center: { lat: WORLD_CAM.lat, lng: WORLD_CAM.lng },
          zoom: WORLD_CAM.zoom, tilt: WORLD_CAM.tilt, heading: WORLD_CAM.heading,
          mapTypeId: "satellite", backgroundColor: "#000000",
          disableDefaultUI: true, clickableIcons: false, isFractionalZoomEnabled: true,
          gestureHandling: "greedy", minZoom: 2, maxZoom: 19,
        });
        map2d.current = map;
        setMode("2d");
        maps.event.addListenerOnce(map, "tilesloaded", () => { if (alive) fly2d(start, 2.1); });
      } catch (e) {
        if (alive) { setMode("off"); setWhy((e as Error).message); }
      }
    })();
    return () => {
      alive = false;
      tween.current?.kill();
      clearPins();
      map3d.current?.remove();
      map3d.current = null;
      map2d.current = null;
    };
    // Montagem única do globo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const next = camFor(selectedUf, selectedCity);
    if (mode === "3d" || mode === "2d") fly(next);
    if (mode === "2d" && gmaps.current && map2d.current) draw2dPins(gmaps.current, map2d.current);
    if (mode === "3d") {
      void loadMaps3d().then((lib) => { if (lib) draw3dPins(lib); });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, selectedUf, selectedCity?.slug, people]);

  useEffect(() => {
    if (!selectedCity || !canPeople) { setPeople(null); setTotal(0); return; }
    let alive = true;
    setBusy(true);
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
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (selectedCity) setParam({ cidade: null });
      else if (selectedUf) setParam({ uf: null, cidade: null });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedCity, selectedUf, setParam]);

  const crumb = selectedCity
    ? ["Órbita", selectedCity.uf.startsWith("US-") ? "EUA" : "Brasil", stateName(selectedCity.uf), selectedCity.name]
    : selectedUf
      ? ["Órbita", selectedUf.startsWith("US-") ? "EUA" : "Brasil", stateName(selectedUf)]
      : ["Órbita", "América"];

  return (
    <section className="overflow-hidden rounded-md border border-line bg-black">
      <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-2.5">
        <div className="min-w-0">
          <p className="eyebrow text-[#CEFF00]">Missão · ranking ao vivo</p>
          <p className="mt-0.5 truncate font-mono text-[11px] uppercase tracking-[0.14em] text-white/70">{crumb.join("  /  ")}</p>
        </div>
        <div className="flex items-center gap-2">
          {(selectedUf || selectedCity) && (
            <button type="button" onClick={() => selectedCity ? setParam({ cidade: null }) : setParam({ uf: null, cidade: null })}
              className="press inline-flex h-8 items-center gap-1 rounded-sm border border-white/15 px-2 text-[12px] text-white/80 hover:bg-white/5">
              <ChevronLeft size={14} />Voltar
            </button>
          )}
          <button type="button" onClick={() => { setParam({ uf: null, cidade: null }); fly({ ...WORLD_CAM }); }}
            className="press grid h-8 w-8 place-items-center rounded-sm border border-white/15 text-[#CEFF00] hover:bg-white/5" title="Visão global" aria-label="Visão global">
            <Globe size={15} />
          </button>
        </div>
      </header>

      <div className="relative grid min-h-[520px] lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="relative min-h-[520px] h-[min(68vh,760px)]">
          <div ref={host} className="absolute inset-0 bg-black" />
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_42%,#000_100%)]" />
          <div className="pointer-events-none absolute inset-0 opacity-[0.07]" style={{ backgroundImage: "repeating-linear-gradient(0deg, #CEFF00 0 1px, transparent 1px 3px)" }} />
          {mode === "boot" && <p className="absolute inset-0 grid place-items-center font-mono text-[11px] uppercase tracking-[0.18em] text-[#CEFF00]">Alçando órbita…</p>}
          {mode === "off" && <p className="absolute inset-0 grid place-items-center px-6 text-center text-[13px] text-white/70">{why || "Mapa indisponível."}</p>}

          <div className="pointer-events-none absolute left-3 top-3 max-w-[70%] rounded-sm border border-[#CEFF00]/30 bg-black/55 px-2 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#CEFF00]">
            <p className="flex items-center gap-1.5"><Compass size={11} />{hud.lat.toFixed(3)}° · {hud.lng.toFixed(3)}°</p>
            <p className="mt-0.5 text-white/55">alt {num(altitudeForZoom(hud.zoom))} m · tilt {Math.round(hud.tilt)}°</p>
          </div>

          <div className="absolute bottom-3 left-3 right-3 flex flex-wrap gap-1 pointer-events-auto">
            {liveStates.filter((s) => s.leads > 0).map((s) => (
              <button key={s.uf} type="button" onClick={() => setParam({ uf: s.uf, cidade: null })}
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
                  return (
                    <Link key={p.id} href={`/builder/cadastros?id=${p.id}`}
                      className="press flex items-center gap-2.5 rounded-sm px-2 py-2 hover:bg-white/5">
                      <Avatar url={p.photo_url} name={name} size={36} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] text-white">{name}</span>
                        <span className="mono text-[11px] text-white/45">{boraId(p.bora_number)}{p.founder ? " · fundador" : ""}</span>
                      </span>
                    </Link>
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
                        className="press flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-white/5">
                        <span>
                          <span className="block text-[13px] text-white">{city.name}</span>
                          <span className="mono text-[10px] uppercase tracking-[0.08em] text-white/40">{city.uf}</span>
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
