"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import gsap from "gsap";
import { Crosshair, Minus, Pause, Play, Plus, Radio } from "lucide-react";
import { EVENT_LABEL } from "@/lib/eventLabels";
import { ago, boraId, time } from "@/lib/format";
import { BRAZIL_CAM, US_CAM, WORLD_CAM, stateCam } from "@/lib/geo/states";
import { loadMaps, mapsKey, type GMap, type GMaps } from "@/lib/maps";
import { OPS_MAP_STYLE } from "@/lib/maps-style";
import { Chip, Empty, cx } from "@/components/ui";
import { pollEvents } from "./actions";
import type { Ev } from "./LiveFeed";
import { locate, type CityGeo, type Spot } from "./geo";

const KEY = new Set(["form_completed", "referred_signup", "share_whatsapp", "share_instagram", "share_copy", "qualification_completed", "founder_view"]);
const VISIT = new Set(["page_view", "geo_prompt", "geo_located", "geo_denied", "geo_outside"]);
const HOT_MS = 90_000;
const LIVE_MS = 5 * 60_000;
const FLAT = { tilt: 0, heading: 0 };
const HOME = { lat: WORLD_CAM.lat, lng: WORLD_CAM.lng, zoom: 4.15 };

type Filter = "all" | "visit" | "key" | "geo";
type Cam = { lat: number; lng: number; zoom: number };
type Pin = { remove: () => void };
type Cluster = { key: string; spot: Spot; events: Ev[] };

function tone(name: string) {
  if (name === "form_completed" || name === "referred_signup") return "#CEFF00";
  if (VISIT.has(name)) return "#7DD3FC";
  if (name.startsWith("share_") || name.startsWith("student_share")) return "#F9A8D4";
  if (name.startsWith("geo_")) return "#FDE68A";
  return "#8AA3B0";
}

function esc(s: string) {
  return s.replace(/[<>&"]/g, "");
}

function bucket(zoom: number) {
  if (zoom < 5) return "land";
  if (zoom < 8) return "uf";
  if (zoom < 11.4) return "city";
  return "event";
}

function clusterOf(events: Ev[], spots: Map<string, Spot>, zoom: number): Cluster[] {
  const groups = new Map<string, Cluster>();
  const level = bucket(zoom);
  for (const e of events.slice(0, 160)) {
    const spot = spots.get(e.id);
    if (!spot) continue;
    const key = level === "land"
      ? (spot.uf?.startsWith("US-") ? "US" : "BR")
      : level === "uf"
        ? (spot.uf ?? `${spot.lat.toFixed(0)}_${spot.lng.toFixed(0)}`)
        : level === "city"
          ? (spot.slug ?? `${spot.lat.toFixed(1)}_${spot.lng.toFixed(1)}`)
          : e.id;
    const cur = groups.get(key);
    if (cur) cur.events.push(e);
    else groups.set(key, { key, spot, events: [e] });
  }
  return [...groups.values()].map((g) => {
    if (g.key === "BR") return { ...g, spot: { lat: BRAZIL_CAM.lat, lng: BRAZIL_CAM.lng, zoom: 4.4, label: "Brasil" } };
    if (g.key === "US") return { ...g, spot: { lat: US_CAM.lat, lng: US_CAM.lng, zoom: 4.1, label: "EUA" } };
    if (level === "uf" && g.spot.uf) {
      const st = stateCam(g.spot.uf);
      if (st) return { ...g, spot: { ...g.spot, lat: st.lat, lng: st.lng, zoom: st.zoom, label: st.name } };
    }
    return g;
  });
}

const CSS = `
@keyframes bosLivePulse{0%{transform:scale(.55);opacity:.8}100%{transform:scale(2.4);opacity:0}}
.bos-ops-frame{pointer-events:none;position:absolute;inset:10px;border:1px solid rgba(206,255,0,.18)}
.bos-ops-frame:before,.bos-ops-frame:after{content:"";position:absolute;width:18px;height:18px;border:1px solid #CEFF00}
.bos-ops-frame:before{top:-1px;left:-1px;border-right:0;border-bottom:0}
.bos-ops-frame:after{top:-1px;right:-1px;border-left:0;border-bottom:0}
.bos-ops-frame i:before,.bos-ops-frame i:after{content:"";position:absolute;width:18px;height:18px;border:1px solid #CEFF00}
.bos-ops-frame i:before{bottom:-1px;left:-1px;border-right:0;border-top:0}
.bos-ops-frame i:after{bottom:-1px;right:-1px;border-left:0;border-top:0}
.bos-ops-grid{pointer-events:none;position:absolute;inset:0;background-image:linear-gradient(rgba(206,255,0,.035) 1px,transparent 1px),linear-gradient(90deg,rgba(206,255,0,.035) 1px,transparent 1px);background-size:56px 56px}
.bos-ops-vignette{pointer-events:none;position:absolute;inset:0;background:radial-gradient(ellipse at center,transparent 52%,#05080b 100%)}
.bos-ops-scan{pointer-events:none;position:absolute;inset:0;opacity:.05;background:repeating-linear-gradient(0deg,#CEFF00 0 1px,transparent 1px 3px)}
.bos-cross{pointer-events:none;position:absolute;left:50%;top:50%;width:28px;height:28px;transform:translate(-50%,-50%)}
.bos-cross:before,.bos-cross:after{content:"";position:absolute;background:rgba(206,255,0,.45)}
.bos-cross:before{left:50%;top:4px;bottom:4px;width:1px}
.bos-cross:after{top:50%;left:4px;right:4px;height:1px}
.bos-pin{display:flex;flex-direction:column;align-items:center;gap:4px}
.bos-pin .bos-lbl{opacity:0;pointer-events:none;padding:2px 7px;border:1px solid rgba(206,255,0,.25);background:#05080be6;color:#CEFF00;font:600 10px ui-monospace,monospace;letter-spacing:.06em;text-transform:uppercase;white-space:nowrap;transition:opacity .12s}
.bos-pin:hover .bos-lbl,.bos-pin.is-on .bos-lbl{opacity:1}
.bos-hud{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:10px;letter-spacing:.12em;text-transform:uppercase}
`;

export function LiveDeck({ initial, cities }: { initial: Ev[]; cities: CityGeo[] }) {
  const [events, setEvents] = useState(initial);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [follow, setFollow] = useState(false);
  const [loop, setLoop] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [picked, setPicked] = useState<string | null>(null);
  const [hud, setHud] = useState<Cam>(HOME);
  const [band, setBand] = useState(bucket(HOME.zoom));
  const [mode, setMode] = useState<"boot" | "on" | "off">("boot");
  const [why, setWhy] = useState("");
  const [now, setNow] = useState(Date.now());

  const host = useRef<HTMLDivElement>(null);
  const cursorEl = useRef<HTMLSpanElement>(null);
  const map2d = useRef<GMap | null>(null);
  const gmaps = useRef<GMaps | null>(null);
  const pins = useRef<Pin[]>([]);
  const tween = useRef<gsap.core.Tween | null>(null);
  const cam = useRef<Cam>(HOME);
  const flying = useRef(false);
  const afterRef = useRef(initial[0]?.at ?? null);
  const followRef = useRef(follow);
  const loopRef = useRef(loop);
  const shownRef = useRef<Ev[]>([]);
  const goToRef = useRef<(ev: Ev, duration?: number) => void>(() => {});
  const idxRef = useRef(0);
  followRef.current = follow;
  loopRef.current = loop;

  const shown = useMemo(() => {
    let list = events;
    if (filter === "key") list = list.filter((e) => KEY.has(e.name));
    else if (filter === "visit") list = list.filter((e) => VISIT.has(e.name));
    else if (filter === "geo") list = list.filter((e) => e.name.startsWith("geo_") || e.path?.startsWith("/cidade") || e.path?.startsWith("/us/city"));
    const needle = q.trim().toLowerCase();
    if (!needle) return list;
    return list.filter((e) => {
      const hay = [EVENT_LABEL[e.name], e.path, e.lead?.name, e.lead?.city, e.lead?.state].join(" ").toLowerCase();
      return hay.includes(needle);
    });
  }, [events, filter, q]);

  const spots = useMemo(() => {
    const map = new Map<string, Spot>();
    for (const e of shown) map.set(e.id, locate(e, cities));
    return map;
  }, [shown, cities]);

  const live = shown.filter((e) => now - new Date(e.at).getTime() < LIVE_MS);
  const visitsNow = live.filter((e) => e.name === "page_view").length;
  const signupsNow = live.filter((e) => e.name === "form_completed" || e.name === "referred_signup").length;
  const citiesNow = new Set(live.map((e) => spots.get(e.id)?.slug).filter(Boolean)).size;

  const syncHud = useCallback(() => {
    const map = map2d.current;
    const c = map?.getCenter();
    const z = map?.getZoom();
    if (!c || z == null) return;
    const next = { lat: c.lat(), lng: c.lng(), zoom: z };
    cam.current = next;
    setHud(next);
    setBand(bucket(z));
  }, []);

  const fly = useCallback((next: Cam, duration = 0.85) => {
    const map = map2d.current;
    if (!map) return;
    tween.current?.kill();
    flying.current = true;
    const from = { ...cam.current };
    tween.current = gsap.to(from, {
      lat: next.lat, lng: next.lng, zoom: next.zoom,
      duration, ease: "power3.inOut",
      onUpdate: () => {
        cam.current = { lat: from.lat, lng: from.lng, zoom: from.zoom };
        map.moveCamera({ center: { lat: from.lat, lng: from.lng }, zoom: from.zoom, ...FLAT });
        setHud({ ...cam.current });
      },
      onComplete: () => { flying.current = false; syncHud(); },
    });
  }, [syncHud]);

  const goTo = useCallback((ev: Ev, duration = 0.85) => {
    const spot = spots.get(ev.id) ?? locate(ev, cities);
    fly({ lat: spot.lat, lng: spot.lng, zoom: Math.min(13.4, Math.max(spot.zoom, 10.5)) }, duration);
  }, [cities, fly, spots]);
  shownRef.current = shown;
  goToRef.current = goTo;

  const userTookMap = useCallback(() => {
    if (flying.current) return;
    tween.current?.kill();
    setFollow(false);
    setLoop(false);
    syncHud();
  }, [syncHud]);

  const zoomBy = (delta: number) => {
    const map = map2d.current;
    if (!map) return;
    setFollow(false);
    setLoop(false);
    flying.current = false;
    tween.current?.kill();
    map.setZoom(Math.min(18, Math.max(2, (map.getZoom() ?? hud.zoom) + delta)));
  };

  const fitSignals = () => {
    const maps = gmaps.current;
    const map = map2d.current;
    if (!maps || !map) return;
    setFollow(false);
    setLoop(false);
    const pts = [...spots.values()];
    if (pts.length < 2) {
      fly(HOME, 0.9);
      return;
    }
    const b = new maps.LatLngBounds();
    for (const s of pts.slice(0, 80)) b.extend({ lat: s.lat, lng: s.lng });
    flying.current = true;
    map.fitBounds(b, { top: 56, right: 56, bottom: 88, left: 64 });
    window.setTimeout(() => { flying.current = false; syncHud(); }, 700);
  };

  const markPins = (id: string | null) => {
    const root = host.current;
    if (!root) return;
    for (const el of root.querySelectorAll<HTMLElement>(".bos-pin")) {
      const ids = el.dataset.ids ?? "";
      el.classList.toggle("is-on", !!id && ids.split(" ").includes(id));
    }
  };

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

    const zoom = map.getZoom() ?? hud.zoom;
    const groups = clusterOf(shown, spots, zoom);
    const level = bucket(zoom);
    groups.forEach((group) => {
      const head = group.events[0];
      const hot = group.events.some((e) => Date.now() - new Date(e.at).getTime() < HOT_MS);
      const color = tone(head.name);
      const n = group.events.length;
      const selected = group.events.some((e) => e.id === picked);
      const size = n > 8 ? 22 : n > 1 ? 16 : head.name === "form_completed" ? 14 : hot ? 11 : 8;
      const label = n > 1
        ? `${n} sinais · ${esc(group.spot.label)}`
        : `${esc(EVENT_LABEL[head.name] ?? head.name)} · ${esc(group.spot.label)}`;
      const html = `<div class="bos-pin${selected ? " is-on" : ""}" data-ids="${group.events.map((e) => e.id).join(" ")}">
        <span style="position:relative;width:${size}px;height:${size}px">
          ${hot ? `<span style="position:absolute;inset:-7px;border-radius:999px;border:1px solid ${color};animation:bosLivePulse 1.6s ease-out infinite"></span>` : ""}
          <span style="display:grid;place-items:center;width:${size}px;height:${size}px;border-radius:999px;background:${color};color:#05080b;font:700 9px ui-monospace,monospace;box-shadow:0 0 ${selected ? 22 : 10}px ${color}">${n > 1 ? n : ""}</span>
        </span>
        <span class="bos-lbl">${label}</span>
      </div>`;
      pins.current.push(make(group.spot.lat, group.spot.lng, html, () => {
        if (n > 1 && level !== "event") {
          setFollow(false);
          setLoop(false);
          const nextZoom = level === "land" ? 5.4 : level === "uf" ? 8.2 : 12.2;
          fly({ lat: group.spot.lat, lng: group.spot.lng, zoom: nextZoom }, 0.7);
          return;
        }
        setPicked(head.id);
        setFollow(false);
        setLoop(false);
        goTo(head, 0.65);
      }, 10 + (hot ? 20 : 0) + (selected ? 40 : 0)));
    });
    markPins(picked);
  }, [band, fly, goTo, picked, shown, spots]);

  useEffect(() => {
    let alive = true;
    const el = host.current;
    if (!el) return;
    if (!mapsKey()) { setMode("off"); setWhy("Falta a chave do Google Maps."); return; }
    const off: Array<{ remove: () => void }> = [];
    (async () => {
      try {
        const maps = await loadMaps();
        if (!alive || !el) return;
        gmaps.current = maps;
        const map = new maps.Map(el, {
          center: { lat: HOME.lat, lng: HOME.lng },
          zoom: HOME.zoom, ...FLAT,
          mapTypeId: "roadmap",
          styles: OPS_MAP_STYLE,
          colorScheme: "DARK",
          renderingType: "RASTER",
          backgroundColor: "#05080b",
          disableDefaultUI: true, clickableIcons: false, isFractionalZoomEnabled: true,
          gestureHandling: "greedy", minZoom: 2, maxZoom: 18, keyboardShortcuts: true,
        });
        map2d.current = map;
        setMode("on");
        off.push(map.addListener("dragstart", () => { flying.current = false; userTookMap(); }));
        off.push(map.addListener("zoom_changed", () => { if (!flying.current) userTookMap(); }));
        off.push(map.addListener("idle", () => syncHud()));
        off.push(map.addListener("click", () => { setPicked(null); markPins(null); }));
        off.push(map.addListener("mousemove", (raw) => {
          const ll = (raw as { latLng?: { lat: () => number; lng: () => number } }).latLng;
          if (ll && cursorEl.current) cursorEl.current.textContent = `${ll.lat().toFixed(3)}° ${ll.lng().toFixed(3)}°`;
        }));
        maps.event.addListenerOnce(map, "tilesloaded", () => {
          if (alive) fly({ ...HOME, zoom: 4.35 }, 1.1);
        });
      } catch (e) {
        if (alive) { setMode("off"); setWhy((e as Error).message); }
      }
    })();
    return () => {
      alive = false;
      tween.current?.kill();
      for (const l of off) l.remove();
      for (const p of pins.current) p.remove();
      pins.current = [];
      map2d.current = null;
    };
  }, [fly, syncHud, userTookMap]);

  useEffect(() => { if (mode === "on") draw(); }, [mode, draw]);

  useEffect(() => {
    const t = setInterval(async () => {
      const r = await pollEvents(afterRef.current);
      if (!r.length) return;
      afterRef.current = r[0]?.at ?? afterRef.current;
      setFresh(new Set(r.map((e) => e.id)));
      setEvents((old) => {
        const seen = new Set(old.map((e) => e.id));
        return [...r.filter((e) => !seen.has(e.id)), ...old].slice(0, 400);
      });
      if (followRef.current && !loopRef.current) goToRef.current(r[0], 0.8);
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
      goToRef.current(ev, 0.75 / speed);
      timer = window.setTimeout(tick, Math.max(420, 1400 / speed));
    };
    let timer = window.setTimeout(tick, 400);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [loop, speed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (e.key === "Escape") { setPicked(null); setFollow(false); setLoop(false); markPins(null); }
      if (e.key === "f" || e.key === "F") setFollow((v) => !v);
      if (e.key === " ") { e.preventDefault(); setLoop((v) => !v); if (!loop) setFollow(false); }
      if (e.key === "+" || e.key === "=") zoomBy(1);
      if (e.key === "-" || e.key === "_") zoomBy(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [loop]);

  const pickedEv = shown.find((e) => e.id === picked) ?? null;
  const pickedSpot = pickedEv ? spots.get(pickedEv.id) : null;

  return (
    <section className="overflow-hidden rounded-md border border-line bg-[#05080b]">
      <style>{CSS}</style>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#CEFF00]/15 px-4 py-2.5">
        <div>
          <p className="eyebrow text-[#CEFF00]">Operação · ao vivo</p>
          <p className="bos-hud mt-0.5 text-white/55">
            {visitsNow} acessos · {signupsNow} cadastros · {citiesNow} cidades · 5 min
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="bos-hud flex items-center gap-1.5 text-[#CEFF00]">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#CEFF00]" />{loop ? "loop" : follow ? "seguir" : "livre"}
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
            <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="h-8 rounded-sm border border-white/15 bg-[#05080b] px-2 text-[12px] text-white">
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
          <div ref={host} className="absolute inset-0 bg-[#05080b]" />
          <div className="bos-ops-grid" />
          <div className="bos-ops-vignette" />
          <div className="bos-ops-scan" />
          <div className="bos-ops-frame"><i /></div>
          <div className="bos-cross" />

          {mode === "boot" && <p className="bos-hud absolute inset-0 grid place-items-center text-[#CEFF00]">Montando o tabuleiro…</p>}
          {mode === "off" && <p className="absolute inset-0 grid place-items-center px-6 text-center text-[13px] text-white/70">{why || "Mapa indisponível."}</p>}

          <div className="pointer-events-none absolute left-3 top-3 border border-[#CEFF00]/25 bg-[#05080b]/80 px-2 py-1.5 text-[#CEFF00]">
            <p className="bos-hud">{hud.lat.toFixed(3)}° · {hud.lng.toFixed(3)}°</p>
            <p className="bos-hud mt-0.5 text-white/50">z {hud.zoom.toFixed(1)} · {bucket(hud.zoom)}</p>
          </div>
          <div className="pointer-events-none absolute right-3 top-3 border border-white/10 bg-[#05080b]/80 px-2 py-1.5 text-right">
            <p className="bos-hud text-[#CEFF00]">{time(new Date(now).toISOString())}</p>
            <p className="bos-hud mt-0.5 text-white/45">cursor <span ref={cursorEl}>—</span></p>
          </div>

          <div className="absolute left-3 top-24 flex flex-col gap-1">
            <button type="button" onClick={() => zoomBy(1)} className="press grid h-8 w-8 place-items-center border border-white/15 bg-[#05080b]/80 text-white/80 hover:border-[#CEFF00]/60" aria-label="Aproximar"><Plus size={14} /></button>
            <button type="button" onClick={() => zoomBy(-1)} className="press grid h-8 w-8 place-items-center border border-white/15 bg-[#05080b]/80 text-white/80 hover:border-[#CEFF00]/60" aria-label="Afastar"><Minus size={14} /></button>
            <button type="button" onClick={fitSignals} className="press grid h-8 w-8 place-items-center border border-white/15 bg-[#05080b]/80 text-[#CEFF00] hover:border-[#CEFF00]/60" aria-label="Enquadrar sinais" title="Enquadrar sinais"><Crosshair size={14} /></button>
          </div>

          <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-end justify-between gap-2">
            <div className="flex flex-wrap gap-1">
              {([["all", "Tudo"], ["visit", "Acessos"], ["key", "Cadastros"], ["geo", "Mapa"]] as const).map(([id, label]) => (
                <button key={id} type="button" onClick={() => setFilter(id)}
                  className={cx("press h-7 rounded-sm border px-2 font-mono text-[10px] uppercase tracking-[0.08em]",
                    filter === id ? "border-[#CEFF00] bg-[#CEFF00] text-black" : "border-white/15 bg-[#05080b]/80 text-white/80")}>
                  {label}
                </button>
              ))}
              <button type="button" onClick={() => fly({ lat: BRAZIL_CAM.lat, lng: BRAZIL_CAM.lng, zoom: 4.6 }, 0.8)}
                className="press h-7 rounded-sm border border-white/15 bg-[#05080b]/80 px-2 font-mono text-[10px] uppercase tracking-[0.08em] text-white/80">BR</button>
              <button type="button" onClick={() => fly({ lat: US_CAM.lat, lng: US_CAM.lng, zoom: 4.1 }, 0.8)}
                className="press h-7 rounded-sm border border-white/15 bg-[#05080b]/80 px-2 font-mono text-[10px] uppercase tracking-[0.08em] text-white/80">US</button>
              <button type="button" onClick={() => fly(HOME, 0.8)}
                className="press h-7 rounded-sm border border-white/15 bg-[#05080b]/80 px-2 font-mono text-[10px] uppercase tracking-[0.08em] text-white/80">Mundo</button>
            </div>
            <p className="bos-hud hidden text-white/35 md:block">arraste · scroll · +/− · F seguir · Esc</p>
          </div>

          {pickedEv && (
            <div className="absolute right-3 top-20 w-[250px] border border-[#CEFF00]/25 bg-[#05080b]/90 p-3">
              <p className="bos-hud text-[#CEFF00]">{EVENT_LABEL[pickedEv.name] ?? pickedEv.name}</p>
              <p className="mt-1 text-[13px] text-white">{pickedSpot?.label} · {ago(pickedEv.at)}</p>
              {pickedEv.lead ? (
                <Link href={`/builder/cadastros?id=${pickedEv.lead.id}`} className="mt-2 block text-[12px] text-[#CEFF00] underline">
                  {boraId(pickedEv.lead.bora_number)} {pickedEv.lead.name}
                </Link>
              ) : <p className="mt-2 text-[12px] text-white/55">Visitante anônimo</p>}
              {pickedEv.path && <p className="mt-1 font-mono text-[11px] text-white/40">{pickedEv.path}</p>}
              <button type="button" onClick={() => { setPicked(null); markPins(null); }} className="bos-hud mt-2 text-white/40 hover:text-white">fechar</button>
            </div>
          )}
        </div>

        <aside className="border-t border-white/10 bg-[#070b10] lg:border-l lg:border-t-0">
          <div className="border-b border-white/10 px-3 py-2">
            <div className="mb-2 flex items-center justify-between">
              <div>
                <p className="eyebrow text-white/50">{shown.length} na trilha</p>
                <h3 className="text-[13.5px] font-semibold text-white">Linha do tempo</h3>
              </div>
              <Radio size={14} className="text-[#CEFF00]" />
            </div>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrar nome, cidade, evento…"
              className="h-8 w-full rounded-sm border border-white/15 bg-[#05080b] px-2 text-[12px] text-white outline-none placeholder:text-white/30 focus:border-[#CEFF00]/50" />
          </div>
          <ol className="max-h-[min(64vh,740px)] overflow-y-auto">
            {shown.map((e) => {
              const hot = now - new Date(e.at).getTime() < HOT_MS;
              return (
                <li key={e.id}>
                  <button type="button"
                    onMouseEnter={() => markPins(e.id)}
                    onMouseLeave={() => markPins(picked)}
                    onClick={() => { setPicked(e.id); setFollow(false); setLoop(false); goTo(e, 0.7); }}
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
