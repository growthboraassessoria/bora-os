"use client";
// Seção "Localização" da ficha do pedido: fonte, cidade/UF, bairro e um mapa pequeno (ou o link para o Google Maps).
import { useEffect, useRef, useState } from "react";
import { dateTime } from "@/lib/format";
import { Chip, KV } from "@/components/ui";
import { loadMaps, mapsKey } from "@/lib/maps";
import { OPS_MAP_STYLE } from "@/lib/maps-style";
import { GEO_SOURCE_LABEL, placeOf, pointsOf, type OrderGeo } from "@/lib/loja/geo";

const mapsLink = (lat: number, lng: number) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;

function MiniMap({ lat, lng, source }: { lat: number; lng: number; source: "gps" | "cep" | "ip" }) {
  const el = useRef<HTMLDivElement | null>(null);
  const [off, setOff] = useState(!mapsKey());
  useEffect(() => {
    if (!mapsKey() || !el.current) return;
    let alive = true;
    loadMaps().then((maps) => {
      if (!alive || !el.current) return;
      const dark = document.documentElement.getAttribute("data-theme") !== "light";
      const map = new maps.Map(el.current, {
        center: { lat, lng }, zoom: source === "gps" ? 15 : source === "cep" ? 14 : 11, mapTypeId: "roadmap",
        styles: dark ? OPS_MAP_STYLE : [], disableDefaultUI: true, clickableIcons: false, gestureHandling: "cooperative",
      });
      const Overlay = maps.OverlayView;
      class Dot extends Overlay {
        node: HTMLDivElement | null = null;
        onAdd() {
          const d = document.createElement("div");
          d.style.cssText = `position:absolute;transform:translate(-50%,-50%);width:14px;height:14px;border-radius:999px;border:2px solid ${source === "cep" ? "#CEFF00" : "#000"};background:${source === "gps" ? "#CEFF00" : source === "cep" ? "#000" : "#71717a"}`;
          this.node = d;
          this.getPanes()?.overlayMouseTarget.appendChild(d);
        }
        draw() {
          const p = this.getProjection()?.fromLatLngToDivPixel(new maps.LatLng(lat, lng));
          if (p && this.node) { this.node.style.left = `${p.x}px`; this.node.style.top = `${p.y}px`; }
        }
        onRemove() { this.node?.remove(); }
      }
      new Dot().setMap(map);
    }).catch(() => alive && setOff(true));
    return () => { alive = false; };
  }, [lat, lng, source]);
  if (off) return null;
  return <div ref={el} className="mt-2 h-36 w-full overflow-hidden rounded-sm border border-line bg-surface-2" aria-label="Mapa do local da compra" />;
}

export function OrderGeoPanel({ geo }: { geo: OrderGeo | null }) {
  if (!geo) {
    return (
      <section>
        <p className="eyebrow mb-1">Localização</p>
        <p className="text-[12.5px] text-fg-3">Sem localização neste pedido (feito antes de a loja registrar, ou sem dado da rede).</p>
      </section>
    );
  }
  const pl = placeOf(geo);
  const pts = pointsOf(geo);
  const best = pts[0];
  const rows: { key: string; label: string; detail: string; at: string }[] = [];
  if (geo.gps) rows.push({ key: "gps", label: GEO_SOURCE_LABEL.gps, detail: geo.gps.accuracy != null ? `precisão de ±${geo.gps.accuracy} m` : "posição do aparelho", at: geo.gps.at });
  if (geo.cep) rows.push({ key: "cep", label: GEO_SOURCE_LABEL.cep, detail: [geo.cep.district, geo.cep.city && `${geo.cep.city}${geo.cep.uf ? `/${geo.cep.uf}` : ""}`].filter(Boolean).join(" · ") || "—", at: geo.cep.at });
  if (geo.ip) rows.push({ key: "ip", label: GEO_SOURCE_LABEL[geo.ip.source] ?? "Rede (IP)", detail: [geo.ip.city, geo.ip.uf, geo.ip.country && geo.ip.country !== "BR" ? geo.ip.country : null].filter(Boolean).join(" · ") || "—", at: geo.ip.at });

  return (
    <section>
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="eyebrow">Localização</p>
        {best && <a href={mapsLink(best.lat, best.lng)} target="_blank" rel="noopener noreferrer" className="eyebrow hover:text-fg">ver no mapa ↗</a>}
      </div>
      <KV k="Cidade" v={pl.city ? `${pl.city}${pl.uf ? `/${pl.uf}` : ""}` : pl.uf ?? "—"} />
      {pl.district && <KV k="Bairro" v={pl.district} />}
      <ul className="mt-1.5 grid gap-1">
        {rows.map((r) => (
          <li key={r.key} className="flex min-w-0 items-center gap-2 text-[12px]">
            <Chip tone={r.key === "gps" ? "signal" : "outline"}>{r.key === "ip" ? "IP" : r.key.toUpperCase()}</Chip>
            <span className="min-w-0 flex-1 truncate text-fg-2" title={`${r.label} · ${r.detail}`}>{r.detail}</span>
            <span className="mono shrink-0 text-[10.5px] text-fg-3">{dateTime(r.at)}</span>
          </li>
        ))}
      </ul>
      {best ? <MiniMap lat={best.lat} lng={best.lng} source={best.source} /> : <p className="mt-1.5 text-[11.5px] text-fg-3">Sem coordenadas: só a cidade.</p>}
    </section>
  );
}
