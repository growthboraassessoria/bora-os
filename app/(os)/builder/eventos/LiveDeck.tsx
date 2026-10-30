"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import gsap from "gsap";
import { Compass, Pause, Play, Radio } from "lucide-react";
import { EVENT_LABEL } from "@/lib/eventLabels";
import { ago, boraId, num, time } from "@/lib/format";
import { WORLD_CAM, altitudeForZoom } from "@/lib/geo/states";
import { loadMaps, mapsKey, type GMap, type GMaps } from "@/lib/maps";
import { Chip, Empty, cx } from "@/components/ui";
import { pollEvents } from "./actions";
import type { Ev } from "./LiveFeed";
import { locate, type CityGeo, type Spot } from "./geo";

const KEY = new Set(["form_completed", "referred_signup", "share_whatsapp", "share_instagram", "share_copy", "qualification_completed", "founder_view"]);
const VISIT = new Set(["page_view", "geo_prompt", "geo_located", "geo_denied", "geo_outside"]);
const HOT_MS = 90_000;
const LIVE_MS = 5 * 60_000;

type Filter = "all" | "visit" | "key" | "geo";
type Cam = { lat: number; lng: number; zoom: number; tilt: number; heading: number };
type Pin = { remove: () => void };

function tone(name: string) {
  if (name === "form_completed" || name === "referred_signup") return "#CEFF00";
  if (VISIT.has(name)) return "#7DD3FC";
  if (name.startsWith("share_") || name.startsWith("student_share")) return "#F9A8D4";
  if (name.startsWith("geo_")) return "#FDE68A";
  return "#A3A3A3";
}

export function LiveDeck({ initial, cities }: { initial: Ev[]; cities: CityGeo[] }) {
  const [events, setEvents] = useState(initial);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<Filter>("all");
  const [follow, setFollow] = useState(true);
  const [loop, setLoop] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [picked, setPicked] = useState<string | null>(null);
  const [hud, setHud] = useState<Cam>({ ...WORLD_CAM, tilt: 28, heading: -18 });
  const [mode, setMode] = useState<"boot" | "on" | "off">("boot");
  const [why, setWhy] = useState("");
  const [now, setNow] = useState(Date.now());

  const host = useRef<HTMLDivElement>(null);
  const map2d = useRef<GMap | null>(null);
  const gmaps = useRef<GMaps | null>(null);
  const pins = useRef<Pin[]>([]);
  const tween = useRef<gsap.core.Tween | null>(null);
  const cam = useRef<Cam>({ ...WORLD_CAM, tilt: 28, heading: -18 });
  const afterRef = useRef(initial[0]?.at ?? null);
  const followRef = useRef(follow);
  const loopRef = useRef(loop);
  const listRef = useRef<Ev[]>(initial);
  const shownRef = useRef<Ev[]>([]);
  const goToRef = useRef<(ev: Ev, duration?: number) => void>(() => {});
  const idxRef = useRef(0);
  followRef.current = follow;
  loopRef.current = loop;
  listRef.current = events;

  const shown = useMemo(() => {
    if (filter === "key") return events.filter((e) => KEY.has(e.name));
    if (filter === "visit") return events.filter((e) => VISIT.has(e.name));
    if (filter === "geo") return events.filter((e) => e.name.startsWith("geo_") || e.path?.startsWith("/cidade") || e.path?.startsWith("/us/city"));
    return events;
  }, [events, filter]);

  const spots = useMemo(() => {
    const map = new Map<string, Spot>();
    for (const e of shown) map.set(e.id, locate(e, cities));
    return map;
  }, [shown, cities]);

  const live = shown.filter((e) => Date.now() - new Date(e.at).getTime() < LIVE_MS);
  const visitsNow = live.filter((e) => e.name === "page_view").length;
  const signupsNow = live.filter((e) => e.name === "form_completed" || e.name === "referred_signup").length;
  const citiesNow = new Set(live.map((e) => spots.get(e.id)?.slug).filter(Boolean)).size;

  const fly = useCallback((next: Cam, duration = 1.15) => {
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
  }, []);

  const goTo = useCallback((ev: Ev, duration = 1.15) => {
    const spot = spots.get(ev.id) ?? locate(ev, cities);
    fly({ lat: spot.lat, lng: spot.lng, zoom: Math.min(14, spot.zoom), tilt: spot.zoom >= 11 ? 52 : 32, heading: -16 }, duration);
  }, [cities, fly, spots]);
  shownRef.current = shown;
  goToRef.current = goTo;

  const draw = useCallback(() => {
    const maps = gmaps.current;
    const map = map2d.current;
    if (!maps || !map) return;
    const g = maps;
    for (const p of pins.current) p.remove();
    pins.current = [];
    const Overlay = g.OverlayView;
    const make = (lat: number, lng: number, html: string, onClick: () => void, z: number): Pin => {
      class PinOverlay extends Overlay {
        el: HTMLDivElement | null = null;
        onAdd() {
          const el = document.createElement("div");
          el.innerHTML = html;
          el.style.cssText = "position:absolute;transform:translate(-50%,-50%);cursor:pointer;z-index:" + z;
          el.addEventListener("click", (e) => { e.stopPropagation(); onClick(); });
          Overlay.preventMapHitsAndGesturesFrom?.(el);
          this.el = el;
          this.getPanes()?.overlayMouseTarget.appendChild(el);
        }
        draw() {
          const p = this.getProjection()?.fromLatLngToDivPixel(new g.LatLng(lat, lng));
          if (p && this.el) { this.el.style.left = p.x + "px"; this.el.style.top = p.y + "px"; }
        }
        onRemove() { this.el?.remove(); this.el = null; }
      }
      const pin = new PinOverlay();
      pin.setMap(map);
      return { remove: () => pin.setMap(null) };
    };

    const recent = shown.slice(0, 80);
    recent.forEach((e, i) => {
      const spot = spots.get(e.id);
      if (!spot) return;
      const age = Date.now() - new Date(e.at).getTime();
      const hot = age < HOT_MS;
      const color = tone(e.name);
      const size = e.name === "form_completed" ? 16 : hot ? 12 : 8;
      const label = (EVENT_LABEL[e.name] ?? e.name).replace(/[<>&"]/g, "");
      const place = (spot.label ?? "").replace(/[<>&"]/g, "");
      const selected = picked === e.id;
      const html = `<div style="display:flex;flex-direction:column;align-items:center;gap:3px">
        <span style="position:relative;width:${size}px;height:${size}px">
          ${hot ? `<span style="position:absolute;inset:-6px;border-radius:999px;border:1px solid ${color};animation:bosLivePulse 1.6s ease-out infinite"></span>` : ""}
          <span style="display:block;width:${size}px;height:${size}px;border-radius:999px;background:${color};box-shadow:0 0 ${selected ? 22 : 12}px ${color};outline:${selected ? "2px solid #fff" : "none"}"></span>
        </span>
        ${i < 12 || selected ? `<span style="padding:2px 6px;border-radius:4px;background:#000c;color:${color};font:600 10px ui-sans-serif;white-space:nowrap">${label}${place ? " · " + place : ""}</span>` : ""}
      </div>`;
      pins.current.push(make(spot.lat, spot.lng, html, () => { setPicked(e.id); setFollow(false); goTo(e, 0.8); }, 10 + (hot ? 20 : 0) + (selected ? 40 : 0)));
    });
  }, [goTo, picked, shown, spots]);

  useEffect(() => {
    let alive = true;
    const el = host.current;
    if (!el) return;
    if (!mapsKey()) { setMode("off"); setWhy("Falta a chave do Google Maps."); return; }
    (async () => {
      try {
        const maps = await loadMaps();
        if (!alive || !el) return;
        gmaps.current = maps;
        const map = new maps.Map(el, {
          center: { lat: WORLD_CAM.lat, lng: WORLD_CAM.lng },
          zoom: WORLD_CAM.zoom, tilt: 28, heading: -18,
          mapTypeId: "satellite", backgroundColor: "#000000",
          disableDefaultUI: true, clickableIcons: false, isFractionalZoomEnabled: true,
          gestureHandling: "greedy", minZoom: 2, maxZoom: 18,
        });
        map2d.current = map;
        setMode("on");
        maps.event.addListenerOnce(map, "tilesloaded", () => {
          if (!alive) return;
          fly({ ...WORLD_CAM, zoom: 3.8, tilt: 28, heading: -18 }, 1.8);
        });
      } catch (e) {
        if (alive) { setMode("off"); setWhy((e as Error).message); }
      }
    })();
    return () => {
      alive = false;
      tween.current?.kill();
      for (const p of pins.current) p.remove();
      pins.current = [];
      map2d.current = null;
    };
  }, [fly]);

  useEffect(() => { if (mode === "on") draw(); }, [mode, draw]);

  useEffect(() => {
    const t = setInterval(async () => {
      const r = await pollEvents(afterRef.current);
      if (!r.length) return;
      afterRef.current = r[0]?.at ?? afterRef.current;
      setFresh(new Set(r.map((e) => e.id)));
      setEvents((old) => {
        const seen = new Set(old.map((e) => e.id));
        const next = [...r.filter((e) => !seen.has(e.id)), ...old].slice(0, 400);
        listRef.current = next;
        return next;
      });
      if (followRef.current && !loopRef.current) goToRef.current(r[0], 1.05);
    }, 3000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!loop) return;
    let alive = true;
    const tick = () => {
      const list = shownRef.current;
      if (!alive || !list.length) {
        timer = window.setTimeout(tick, 800);
        return;
      }
      const chrono = [...list].reverse();
      const ev = chrono[idxRef.current % chrono.length];
      idxRef.current += 1;
      setPicked(ev.id);
      goToRef.current(ev, 0.9 / speed);
      timer = window.setTimeout(tick, Math.max(420, 1400 / speed));
    };
    let timer = window.setTimeout(tick, 400);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [loop, speed]);

  const pickedEv = shown.find((e) => e.id === picked) ?? null;

  return (
    <section className="overflow-hidden rounded-md border border-line bg-black">
      <style>{`@keyframes bosLivePulse{0%{transform:scale(.6);opacity:.85}100%{transform:scale(2.6);opacity:0}}`}</style>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-2.5">
        <div>
          <p className="eyebrow text-[#CEFF00]">Ao vivo · satélite</p>
          <p className="mt-0.5 font-mono text-[11px] uppercase tracking-[0.14em] text-white/60">
            {visitsNow} acessos · {signupsNow} cadastros · {citiesNow} cidades · últimos 5 min
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="mono flex items-center gap-1.5 text-[10.5px] uppercase tracking-[0.08em] text-[#CEFF00]">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#CEFF00]" />{loop ? "loop" : "ao vivo"}
          </span>
          <button type="button" onClick={() => setFollow((v) => !v)}
            className={cx("press h-8 rounded-sm border px-2 text-[12px]", follow ? "border-[#CEFF00] bg-[#CEFF00] text-black" : "border-white/15 text-white/80")}>
            Seguir
          </button>
          <button type="button" onClick={() => { setLoop((v) => !v); if (!loop) setFollow(false); }}
            className={cx("press inline-flex h-8 items-center gap-1 rounded-sm border px-2 text-[12px]", loop ? "border-[#CEFF00] bg-[#CEFF00] text-black" : "border-white/15 text-white/80")}>
            {loop ? <Pause size={13} /> : <Play size={13} />}Loop
          </button>
          {loop && (
            <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="h-8 rounded-sm border border-white/15 bg-black px-2 text-[12px] text-white">
              <option value={0.5}>0,5×</option>
              <option value={1}>1×</option>
              <option value={2}>2×</option>
              <option value={4}>4×</option>
            </select>
          )}
        </div>
      </header>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="relative min-h-[520px] h-[min(72vh,820px)]">
          <div ref={host} className="absolute inset-0 bg-black" />
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_46%,#000_100%)]" />
          {mode === "boot" && <p className="absolute inset-0 grid place-items-center font-mono text-[11px] uppercase tracking-[0.18em] text-[#CEFF00]">Ligando o satélite…</p>}
          {mode === "off" && <p className="absolute inset-0 grid place-items-center px-6 text-center text-[13px] text-white/70">{why || "Mapa indisponível."}</p>}

          <div className="pointer-events-none absolute left-3 top-3 rounded-sm border border-[#CEFF00]/30 bg-black/55 px-2 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#CEFF00]">
            <p className="flex items-center gap-1.5"><Compass size={11} />{hud.lat.toFixed(3)}° · {hud.lng.toFixed(3)}°</p>
            <p className="mt-0.5 text-white/55">alt {num(altitudeForZoom(hud.zoom))} m · {time(new Date(now).toISOString())}</p>
          </div>

          <div className="absolute bottom-3 left-3 right-3 flex flex-wrap gap-1">
            {([["all", "Tudo"], ["visit", "Acessos"], ["key", "Cadastros"], ["geo", "Mapa"]] as const).map(([id, label]) => (
              <button key={id} type="button" onClick={() => setFilter(id)}
                className={cx("press h-7 rounded-sm border px-2 font-mono text-[10px] uppercase tracking-[0.08em]",
                  filter === id ? "border-[#CEFF00] bg-[#CEFF00] text-black" : "border-white/15 bg-black/60 text-white/80")}>
                {label}
              </button>
            ))}
          </div>

          {pickedEv && (
            <div className="absolute right-3 top-3 max-w-[260px] rounded-sm border border-white/15 bg-black/75 p-3">
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#CEFF00]">{EVENT_LABEL[pickedEv.name] ?? pickedEv.name}</p>
              <p className="mt-1 text-[13px] text-white">{spots.get(pickedEv.id)?.label} · {ago(pickedEv.at)}</p>
              {pickedEv.lead ? (
                <Link href={`/builder/cadastros?id=${pickedEv.lead.id}`} className="mt-2 block text-[12px] text-[#CEFF00] underline">
                  {boraId(pickedEv.lead.bora_number)} {pickedEv.lead.name}
                </Link>
              ) : <p className="mt-2 text-[12px] text-white/55">Visitante anônimo</p>}
              {pickedEv.path && <p className="mt-1 font-mono text-[11px] text-white/40">{pickedEv.path}</p>}
            </div>
          )}
        </div>

        <aside className="border-t border-white/10 bg-[#070708] lg:border-l lg:border-t-0">
          <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
            <div>
              <p className="eyebrow text-white/50">{shown.length} na linha</p>
              <h3 className="text-[13.5px] font-semibold text-white">Linha do tempo</h3>
            </div>
            <Radio size={14} className="text-[#CEFF00]" />
          </div>
          <ol className="max-h-[min(72vh,820px)] overflow-y-auto">
            {shown.map((e) => {
              const hot = Date.now() - new Date(e.at).getTime() < HOT_MS;
              return (
                <li key={e.id}>
                  <button type="button" onClick={() => { setPicked(e.id); setFollow(false); setLoop(false); goTo(e, 0.85); }}
                    className={cx("flex w-full items-start gap-2 border-b border-white/5 px-3 py-2 text-left hover:bg-white/5",
                      picked === e.id && "bg-white/8", fresh.has(e.id) && "bg-[#CEFF00]/10")}>
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: tone(e.name), boxShadow: hot ? `0 0 10px ${tone(e.name)}` : undefined }} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-[12.5px] text-white">{EVENT_LABEL[e.name] ?? e.name}</span>
                        <span className="mono shrink-0 text-[10px] text-white/40">{time(e.at)}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-[11.5px] text-white/50">
                        {e.lead ? <><span className="mono">{boraId(e.lead.bora_number)}</span> {e.lead.name} · {e.lead.city}</> : spots.get(e.id)?.label ?? "visitante"}
                        {e.path ? ` · ${e.path}` : ""}
                      </span>
                    </span>
                    {hot && <Chip tone="signal">agora</Chip>}
                  </button>
                </li>
              );
            })}
          </ol>
          {!shown.length && <Empty title="Nenhum evento neste filtro." />}
        </aside>
      </div>
    </section>
  );
}
