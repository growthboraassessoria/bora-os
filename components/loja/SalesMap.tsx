"use client";
// Mapa de compras (Google Maps): Brasil → estado → cidade.
// Brasil: bolha por estado (tamanho = pedidos, cor = receita). Estado: bolha por cidade. Cidade: pontos por GPS, CEP/bairro e IP.
// Clicar em estado/cidade filtra o painel inteiro (uf/cidade na URL). Clicar num ponto mostra os pedidos dali.
// Sem chave do Google: só o ranking e um aviso. Cidades e bairros sem coordenada passam pelo Geocoder, com cache no navegador.
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSetParam } from "@/components/builder/Filters";
import { cx } from "@/components/ui";
import { loadMaps, mapsKey, type GMap, type GMaps } from "@/lib/maps";
import { OPS_MAP_STYLE } from "@/lib/maps-style";
import { BRAZIL_CAM, stateCam } from "@/lib/geo/states";
import { normPlace } from "@/lib/loja/geo";
import type { MapData, MapOrder } from "@/lib/loja/map-data";
import { brl } from "@/lib/loja/types";

type Group = { key: string; label: string; uf: string | null; orders: MapOrder[]; cents: number };
type Picked = { title: string; orders: MapOrder[] };
type Pin = { remove: () => void };
type LL = { lat: number; lng: number };

const LIGHT_STYLE: Record<string, unknown>[] = [
  { elementType: "geometry", stylers: [{ color: "#f1f1f2" }] },
  { elementType: "labels.icon", stylers: [{ visibility: "off" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#6b6b75" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#f7f7f8" }] },
  { featureType: "administrative.province", elementType: "geometry.stroke", stylers: [{ color: "#b4b4bb" }, { weight: 0.8 }] },
  { featureType: "poi", stylers: [{ visibility: "off" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#ffffff" }] },
  { featureType: "transit", stylers: [{ visibility: "off" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#d9dbe0" }] },
];

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" })[c]!);
const fmtDate = (iso: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const pctOf = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");

/** Cinza → verde do sinal conforme a receita (t de 0 a 1). */
function heat(t: number) {
  const a = [113, 113, 122];
  const b = [206, 255, 0];
  const c = a.map((x, i) => Math.round(x + (b[i] - x) * Math.max(0, Math.min(1, t))));
  return `rgb(${c.join(",")})`;
}

function groupBy(list: MapOrder[], key: (o: MapOrder) => string | null, label: (o: MapOrder) => string): Group[] {
  const m = new Map<string, Group>();
  for (const o of list) {
    const k = key(o);
    if (!k) continue;
    const g = m.get(k) ?? { key: k, label: label(o), uf: o.uf, orders: [], cents: 0 };
    g.orders.push(o);
    g.cents += o.cents;
    m.set(k, g);
  }
  return [...m.values()].sort((a, b) => b.orders.length - a.orders.length || b.cents - a.cents);
}

const avg = (pts: LL[]): LL | null => (pts.length ? { lat: pts.reduce((n, p) => n + p.lat, 0) / pts.length, lng: pts.reduce((n, p) => n + p.lng, 0) / pts.length } : null);

// ---------- Cache do Geocoder (no navegador; nunca vai para o servidor) ----------
const CACHE_KEY = "bora.os.loja.geocache.v1";
function readCache(): Record<string, [number, number] | 0> {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY) || "{}"); } catch { return {}; }
}
function writeCache(c: Record<string, [number, number] | 0>) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(c)); } catch { /* sem armazenamento: só não guarda */ }
}
type Geocoder = { geocode: (req: Record<string, unknown>) => Promise<{ results: { geometry: { location: { lat: () => number; lng: () => number } } }[] }> };

export function SalesMap({ data, uf, cidade }: { data: MapData; uf: string | null; cidade: string | null }) {
  const set = useSetParam();
  const level: "brasil" | "estado" | "cidade" = cidade ? "cidade" : uf ? "estado" : "brasil";
  const [picked, setPicked] = useState<Picked | null>(null);
  // Painel ao lado do mapa: uma lista por vez (abas), da mesma altura do mapa.
  const [tab, setTab] = useState<"local" | "cidades" | "pedidos">("local");
  useEffect(() => { if (picked) setTab("pedidos"); }, [picked]);
  const [mode, setMode] = useState<"loading" | "on" | "off">(mapsKey() ? "loading" : "off");
  const [why, setWhy] = useState(mapsKey() ? "" : "Falta a chave NEXT_PUBLIC_GOOGLE_MAPS_API_KEY.");
  const [coords, setCoords] = useState<Record<string, LL | null>>({});
  const el = useRef<HTMLDivElement | null>(null);
  const gm = useRef<{ maps: GMaps; map: GMap } | null>(null);
  const geocoder = useRef<Geocoder | null>(null);
  const pins = useRef<Pin[]>([]);

  useEffect(() => setPicked(null), [uf, cidade]);

  const br = useMemo(() => data.orders.filter((o) => !o.country), [data.orders]);
  const foreign = data.orders.length - br.length;
  const states = useMemo(() => groupBy(br, (o) => o.uf, (o) => o.uf ?? ""), [br]);
  const inUf = useMemo(() => (uf ? br.filter((o) => o.uf === uf) : br), [br, uf]);
  const cities = useMemo(() => groupBy(inUf, (o) => (o.city ? `${o.uf ?? ""}|${normPlace(o.city)}` : null), (o) => o.city ?? ""), [inUf]);
  const inCity = useMemo(() => (cidade ? inUf.filter((o) => normPlace(o.city) === normPlace(cidade)) : []), [inUf, cidade]);
  const districts = useMemo(() => groupBy(inCity, (o) => normPlace(o.district) || "-", (o) => o.district || "Sem bairro (só IP ou GPS)"), [inCity]);
  const scope = level === "cidade" ? inCity : level === "estado" ? inUf : br;
  const scopeCents = scope.reduce((n, o) => n + o.cents, 0);

  // Centro de cada cidade: média das coordenadas do CEP; sem CEP, as do IP; sem nada, o Geocoder.
  const ownCenter = (g: Group): LL | null =>
    avg(g.orders.flatMap((o) => o.pts.filter((p) => p.source === "cep")))
    ?? avg(g.orders.filter((o) => o.placeSource !== "cep").flatMap((o) => o.pts.filter((p) => p.source === "ip")));
  const cityCenter = (g: Group): LL | null => ownCenter(g) ?? coords[`c:${g.key}`] ?? null;

  // Pede ao Geocoder o que falta (cidades no estado, bairros na cidade). Uma vez por nome; guarda no navegador.
  useEffect(() => {
    if (mode !== "on" || !geocoder.current) return;
    const want: { key: string; address: string }[] = [];
    if (level !== "brasil") {
      for (const g of cities) {
        if (ownCenter(g)) continue;
        want.push({ key: `c:${g.key}`, address: `${g.label}, ${g.uf ?? ""}, Brasil` });
      }
    }
    if (level === "cidade") {
      for (const o of inCity) {
        if (o.placeSource !== "cep" || !o.district || o.pts.some((p) => p.source === "cep")) continue;
        want.push({ key: `b:${o.uf}|${normPlace(o.city)}|${normPlace(o.district)}`, address: `${o.district}, ${o.city} - ${o.uf}, Brasil` });
      }
    }
    const cache = readCache();
    const fromCache: Record<string, LL | null> = {};
    const todo = want.filter((w, i, a) => a.findIndex((x) => x.key === w.key) === i).filter((w) => {
      if (coords[w.key] !== undefined) return false;
      const c = cache[w.key];
      if (c === undefined) return true;
      fromCache[w.key] = c ? { lat: c[0], lng: c[1] } : null;
      return false;
    });
    if (Object.keys(fromCache).length) setCoords((x) => ({ ...x, ...fromCache }));
    if (!todo.length) return;
    let alive = true;
    (async () => {
      for (const w of todo.slice(0, 25)) {
        try {
          const r = await geocoder.current!.geocode({ address: w.address, region: "br" });
          const loc = r.results[0]?.geometry.location;
          const ll = loc ? { lat: loc.lat(), lng: loc.lng() } : null;
          cache[w.key] = ll ? [ll.lat, ll.lng] : 0;
          if (alive) setCoords((x) => ({ ...x, [w.key]: ll }));
        } catch {
          if (alive) setCoords((x) => ({ ...x, [w.key]: null }));
        }
      }
      writeCache(cache);
    })();
    return () => { alive = false; };
    // coords fica de fora de propósito: o efeito só olha o que ainda não foi pedido.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, level, cities, inCity]);

  // Monta o mapa uma vez.
  useEffect(() => {
    if (!mapsKey() || !el.current) return;
    let alive = true;
    (async () => {
      try {
        const maps = await loadMaps();
        if (!alive || !el.current) return;
        const dark = document.documentElement.getAttribute("data-theme") !== "light";
        const map = new maps.Map(el.current, {
          center: { lat: BRAZIL_CAM.lat, lng: BRAZIL_CAM.lng }, zoom: 3.6, mapTypeId: "roadmap",
          styles: dark ? OPS_MAP_STYLE : LIGHT_STYLE, backgroundColor: dark ? "#0c1218" : "#f1f1f2",
          disableDefaultUI: true, zoomControl: true, clickableIcons: false, isFractionalZoomEnabled: true, gestureHandling: "cooperative", minZoom: 3, maxZoom: 18,
        });
        gm.current = { maps, map };
        try {
          const lib = (await maps.importLibrary("geocoding")) as { Geocoder: new () => Geocoder };
          geocoder.current = new lib.Geocoder();
        } catch {
          geocoder.current = null;
        }
        if (alive) setMode("on");
      } catch (e) {
        if (alive) { setMode("off"); setWhy((e as Error).message); }
      }
    })();
    return () => {
      alive = false;
      for (const p of pins.current) p.remove();
      pins.current = [];
      gm.current = null;
    };
  }, []);

  // Desenha as bolhas e os pontos do nível atual.
  useEffect(() => {
    const g = gm.current;
    if (mode !== "on" || !g) return;
    const { maps, map } = g;
    for (const p of pins.current) p.remove();
    pins.current = [];
    const Overlay = maps.OverlayView;
    const make = (ll: LL, html: string, onClick: () => void, z: number) => {
      class PinOverlay extends Overlay {
        node: HTMLDivElement | null = null;
        onAdd() {
          const d = document.createElement("div");
          d.innerHTML = html;
          d.style.cssText = `position:absolute;transform:translate(-50%,-50%);cursor:pointer;z-index:${z}`;
          d.addEventListener("click", (e) => { e.stopPropagation(); onClick(); });
          Overlay.preventMapHitsAndGesturesFrom?.(d);
          this.node = d;
          this.getPanes()?.overlayMouseTarget.appendChild(d);
        }
        draw() {
          const p = this.getProjection()?.fromLatLngToDivPixel(new maps.LatLng(ll.lat, ll.lng));
          if (p && this.node) { this.node.style.left = `${p.x}px`; this.node.style.top = `${p.y}px`; }
        }
        onRemove() { this.node?.remove(); this.node = null; }
      }
      const pin = new PinOverlay();
      pin.setMap(map);
      pins.current.push({ remove: () => pin.setMap(null) });
    };
    const bubble = (label: string, n: number, cents: number, maxN: number, maxC: number) => {
      // No celular as bolhas são menores (o Brasil inteiro cabe em ~350 px).
      const span = (el.current?.clientWidth ?? 800) < 500 ? 26 : 44;
      const size = Math.round(16 + Math.min(span, Math.sqrt(n / Math.max(1, maxN)) * span));
      return `<div style="display:flex;flex-direction:column;align-items:center;gap:3px" title="${esc(label)} · ${n} pedido(s) · ${esc(brl(cents))}">`
        + `<span style="display:grid;place-items:center;width:${size}px;height:${size}px;border-radius:999px;background:${heat(cents / Math.max(1, maxC))};opacity:.9;border:1px solid #000;color:#000;font:700 11px ui-monospace,monospace">${n}</span>`
        + `<span style="padding:1px 5px;border-radius:3px;background:#000c;color:#fff;font:600 10px ui-sans-serif,system-ui;white-space:nowrap">${esc(label)}</span></div>`;
    };
    const bounds = new maps.LatLngBounds();
    let nb = 0;

    if (level === "brasil") {
      const maxN = Math.max(1, ...states.map((s) => s.orders.length));
      const maxC = Math.max(1, ...states.map((s) => s.cents));
      for (const s of states) {
        const c = stateCam(s.key);
        if (!c) continue;
        make({ lat: c.lat, lng: c.lng }, bubble(s.key, s.orders.length, s.cents, maxN, maxC), () => set({ uf: s.key, cidade: null }), 10);
      }
      map.moveCamera({ center: { lat: BRAZIL_CAM.lat, lng: BRAZIL_CAM.lng }, zoom: (el.current?.clientWidth ?? 800) < 500 ? 3.2 : 3.9 });
    } else if (level === "estado") {
      const maxN = Math.max(1, ...cities.map((s) => s.orders.length));
      const maxC = Math.max(1, ...cities.map((s) => s.cents));
      for (const ci of cities) {
        const ll = cityCenter(ci);
        if (!ll) continue;
        bounds.extend(ll); nb++;
        make(ll, bubble(ci.label, ci.orders.length, ci.cents, maxN, maxC), () => set({ uf: ci.uf ?? uf, cidade: ci.label }), 10 + ci.orders.length);
      }
      const st = uf ? stateCam(uf) : undefined;
      if (nb > 1) map.fitBounds(bounds, 48);
      else if (st) map.moveCamera({ center: { lat: st.lat, lng: st.lng }, zoom: st.zoom - 0.6 });
    } else {
      // Cidade: um ponto por fonte. Pedidos no mesmo lugar viram um ponto só, com o número.
      const spots = new Map<string, { ll: LL; source: "gps" | "cep" | "ip"; orders: MapOrder[]; title: string }>();
      const center = cities[0] ? cityCenter(cities.find((c) => normPlace(c.label) === normPlace(cidade)) ?? cities[0]) : null;
      const add = (o: MapOrder, ll: LL, source: "gps" | "cep" | "ip", title: string) => {
        const k = `${source}|${ll.lat.toFixed(4)},${ll.lng.toFixed(4)}`;
        const s = spots.get(k) ?? { ll, source, orders: [], title };
        s.orders.push(o);
        spots.set(k, s);
      };
      // Cada pedido aparece pelo GPS e pelo CEP/bairro (os dois, se tiver). Só com IP, um ponto aproximado no centro da cidade.
      for (const o of inCity) {
        const gps = o.pts.find((p) => p.source === "gps");
        if (gps) add(o, gps, "gps", `GPS${gps.accuracy ? ` · ±${gps.accuracy} m` : ""}`);
        if (o.placeSource === "cep") {
          const ll = o.pts.find((p) => p.source === "cep") ?? coords[`b:${o.uf}|${normPlace(o.city)}|${normPlace(o.district)}`] ?? center;
          if (ll) add(o, ll, "cep", `CEP · ${o.district ?? "bairro não informado"}`);
        } else if (!gps) {
          const ll = o.pts.find((p) => p.source === "ip") ?? center;
          if (ll) add(o, ll, "ip", "Aproximado pela rede (IP)");
        }
      }
      for (const s of spots.values()) {
        bounds.extend(s.ll); nb++;
        const n = s.orders.length;
        const dot = s.source === "gps"
          ? `<span style="display:grid;place-items:center;min-width:16px;height:16px;padding:0 3px;border-radius:999px;background:#CEFF00;border:2px solid #000;color:#000;font:700 9px ui-monospace,monospace">${n > 1 ? n : ""}</span>`
          : s.source === "cep"
            ? `<span style="display:grid;place-items:center;min-width:18px;height:18px;padding:0 3px;border-radius:999px;background:#000;border:2px solid #CEFF00;color:#CEFF00;font:700 9px ui-monospace,monospace">${n > 1 ? n : ""}</span>`
            : `<span style="display:grid;place-items:center;min-width:18px;height:18px;padding:0 4px;border-radius:999px;background:#a1a1aa;border:2px solid #000;color:#000;font:700 10px ui-monospace,monospace;opacity:.9">${n > 1 ? n : ""}</span>`;
        make(s.ll, `<div title="${esc(s.title)} · ${n} pedido(s)">${dot}</div>`, () => setPicked({ title: s.title, orders: s.orders }), s.source === "gps" ? 30 : s.source === "cep" ? 20 : 10);
      }
      if (nb > 1) map.fitBounds(bounds, 48);
      else if (nb === 1 || center) {
        const only = [...spots.values()][0]?.ll ?? center!;
        map.moveCamera({ center: only, zoom: 13 });
      }
    }
    // cityCenter e set mudam a cada render; o desenho segue os dados abaixo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, level, states, cities, inCity, coords, uf, cidade]);

  const list = picked?.orders ?? [...scope].sort((a, b) => b.at.localeCompare(a.at));
  const rankRows = level === "brasil" ? states : level === "estado" ? cities : districts;
  const rankTitle = level === "brasil" ? "Estados" : level === "estado" ? `Cidades · ${uf}` : `Bairros · ${cidade}`;

  const drill = (g: Group) => {
    if (level === "brasil") return set({ uf: g.key, cidade: null });
    if (level === "estado") return set({ uf: g.uf ?? uf, cidade: g.label });
    setPicked({ title: g.label, orders: g.orders });
  };

  // Linha do ranking: nome, pedidos, receita e barra de participação (sem tabela, para não cortar a coluna de %).
  const Rank = ({ rows, cityLink }: { rows: Group[]; cityLink?: boolean }) =>
    rows.length ? (
      <ul className="divide-y divide-line">
        {rows.slice(0, 30).map((g) => {
          const share = scope.length ? g.orders.length / scope.length : 0;
          return (
            <li key={g.key}>
              <button type="button" onClick={() => (cityLink ? set({ uf: g.uf, cidade: g.label }) : drill(g))}
                className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 px-3 py-2 text-left text-[12.5px] hover:bg-surface-2">
                <span className="truncate" title={g.label}>{g.label}{cityLink && g.uf ? <span className="text-fg-3"> · {g.uf}</span> : null}</span>
                <span className="num whitespace-nowrap text-right"><span className="text-fg">{g.orders.length}</span><span className="text-fg-3"> · {brl(g.cents)}</span></span>
                <span className="col-span-2 flex items-center gap-2">
                  <span className="h-1 flex-1 overflow-hidden rounded-full bg-surface-2"><span className="block h-full rounded-full bg-signal/70" style={{ width: `${Math.max(2, share * 100)}%` }} /></span>
                  <span className="num w-9 text-right text-[10.5px] text-fg-3">{pctOf(g.orders.length, scope.length)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    ) : <p className="p-3 text-fg-3">Nenhum pedido com local aqui.</p>;

  const topState = states[0];
  const topCity = cities[0];
  const kpis: { k: string; v: React.ReactNode; s?: string }[] = [
    { k: "Com localização", v: pctOf(data.withGeo, data.total), s: `${data.withGeo} de ${data.total} pedidos pagos` },
    { k: "Por GPS (exato)", v: pctOf(data.withGps, data.total), s: `${data.withGps} pedido(s)` },
    { k: "Estados", v: String(states.length), s: topState ? `mais vendas: ${topState.label} (${pctOf(topState.orders.length, br.length)})` : "—" },
    { k: "Cidades", v: String(new Set(br.filter((o) => o.city).map((o) => `${o.uf}|${normPlace(o.city ?? "")}`)).size), s: topCity ? `mais vendas: ${topCity.label}` : "—" },
  ];
  const tabs: { id: typeof tab; label: string; n: number }[] = [
    { id: "local", label: level === "brasil" ? "Estados" : level === "estado" ? "Cidades" : "Bairros", n: rankRows.length },
    ...(level === "brasil" ? [{ id: "cidades" as const, label: "Cidades", n: cities.length }] : []),
    { id: "pedidos", label: "Pedidos", n: list.length },
  ];
  const activeTab = tabs.some((t) => t.id === tab) ? tab : "local";

  return (
    <div className="grid min-w-0 gap-4">
      {/* Números do local, numa faixa só */}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-sm border border-line bg-line lg:grid-cols-4">
        {kpis.map((x) => (
          <div key={x.k} className="min-w-0 bg-bg px-3 py-2.5">
            <p className="eyebrow truncate">{x.k}</p>
            <p className="num mt-1 text-[20px] leading-none">{x.v}</p>
            {x.s && <p className="mt-1 truncate text-[11px] text-fg-3" title={x.s}>{x.s}</p>}
          </div>
        ))}
      </div>

      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          <nav className="mb-2 flex min-w-0 flex-wrap items-center gap-1 text-[12px]" aria-label="Nível do mapa">
            <button type="button" onClick={() => set({ uf: null, cidade: null })} className={cx("rounded-xs px-1.5 py-0.5 hover:bg-surface-2", level === "brasil" ? "text-fg" : "text-fg-3")}>Brasil</button>
            {uf && <><span className="text-fg-3">›</span><button type="button" onClick={() => set({ cidade: null })} className={cx("rounded-xs px-1.5 py-0.5 hover:bg-surface-2", level === "estado" ? "text-fg" : "text-fg-3")}>{stateCam(uf)?.name ?? uf}</button></>}
            {cidade && <><span className="text-fg-3">›</span><span className="truncate px-1.5 py-0.5 text-fg">{cidade}</span></>}
            <span className="mono ml-auto text-[10.5px] text-fg-3">{scope.length} pedido(s) · {brl(scopeCents)}{foreign ? ` · ${foreign} fora do Brasil` : ""}</span>
          </nav>
          <div className="relative overflow-hidden rounded-sm border border-line bg-surface-2">
            <div ref={el} className={cx("h-[360px] w-full md:h-[540px]", mode === "off" && "hidden")} aria-label="Mapa de compras" />
            {mode === "loading" && <p className="absolute inset-0 grid place-items-center text-fg-3">Carregando o mapa…</p>}
            {mode === "off" && (
              <div className="p-4 text-[12.5px] text-fg-2">
                <p className="font-medium text-fg">Mapa indisponível</p>
                <p className="mt-1 text-fg-3">{why} O ranking ao lado continua valendo. Para o mapa, a chave do Google precisa das APIs Maps JavaScript e Geocoding.</p>
              </div>
            )}
            {/* Legenda dentro do mapa */}
            {mode !== "off" && (
              <div className="pointer-events-none absolute left-2 top-2 flex max-w-[calc(100%-16px)] flex-wrap items-center gap-x-3 gap-y-1 rounded-sm border border-line bg-bg/85 px-2.5 py-1.5 text-[11px] text-fg-2 backdrop-blur">
                {level === "cidade" ? (
                  <>
                    <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full border-2 border-black bg-[#CEFF00]" />GPS (exato)</span>
                    <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full border-2 border-[#CEFF00] bg-black" />CEP / bairro</span>
                    <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#71717a]" />IP (aproximado)</span>
                  </>
                ) : (
                  <>
                    <span>Tamanho = pedidos</span>
                    <span className="flex items-center gap-1.5">Cor = receita <span className="h-2 w-14 rounded-xs" style={{ background: `linear-gradient(90deg, ${heat(0)}, ${heat(1)})` }} /></span>
                    <span className="text-fg-3">toque para entrar</span>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Painel do lado: abas, mesma altura do mapa, rolagem interna */}
        <aside className="flex min-w-0 flex-col overflow-hidden rounded-sm border border-line bg-bg xl:mt-[30px] xl:h-[540px]">
          <div className="flex shrink-0 items-center gap-1 border-b border-line p-1.5" role="tablist">
            {tabs.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={activeTab === t.id} onClick={() => setTab(t.id)}
                className={cx("flex-1 rounded-xs px-2 py-1.5 text-[12px] transition-colors", activeTab === t.id ? "bg-surface-2 text-fg" : "text-fg-3 hover:text-fg")}>
                {t.label} <span className="num text-fg-3">{t.n}</span>
              </button>
            ))}
          </div>
          {activeTab === "pedidos" && picked && (
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-3 py-1.5 text-[11.5px]">
              <span className="truncate text-fg-2">{picked.title}</span>
              <button type="button" className="eyebrow hover:text-fg" onClick={() => setPicked(null)}>ver todos</button>
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto max-xl:max-h-[420px]">
            {activeTab === "local" && <Rank rows={rankRows} />}
            {activeTab === "cidades" && <Rank rows={cities} cityLink />}
            {activeTab === "pedidos" && (list.length ? (
              <ul className="divide-y divide-line">
                {list.slice(0, 100).map((o) => (
                  <li key={o.id}>
                    <Link href={`/loja/pedidos?id=${o.id}`} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-baseline gap-x-2 px-3 py-2 text-[12px] hover:bg-surface-2">
                      <span className="mono font-medium">{o.code}</span>
                      <span className="truncate text-fg-3">{o.first}{o.city ? ` · ${o.city}` : ""}</span>
                      <span className="num text-right">{brl(o.cents)}</span>
                      <span className="col-span-3 mono text-[10.5px] text-fg-3">{fmtDate(o.at)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="p-3 text-fg-3">Nenhum pedido com localização neste filtro.</p>)}
          </div>
        </aside>
      </div>
    </div>
  );
}
