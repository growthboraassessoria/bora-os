"use client";
// Barra de filtros do painel da Loja. Tudo fica na URL (useSetParam): o link compartilhado abre a mesma visão.
import { useState } from "react";
import { X } from "lucide-react";
import { useSetParam } from "@/components/builder/Filters";
import { cx } from "@/components/ui";
import { PRESETS, WEEKDAYS, type PainelFilters as F } from "@/lib/loja/filters";

type Opt = { value: string; label: string };
const sel = "h-10 md:h-8 w-full min-w-0 rounded-[10px] md:rounded-sm border border-line-strong bg-surface px-2 text-[12px] text-fg";
const HOURS = Array.from({ length: 24 }, (_, h) => h);

export function PainelFilters({ f, rangeLabel, ufs, cities, products, coupons }: {
  f: F; rangeLabel: string; ufs: Opt[]; cities: Opt[]; products: Opt[]; coupons: Opt[];
}) {
  const set = useSetParam();
  const preset = (id: string) => set({ p: id === "30d" ? null : id, de: null, ate: null });
  const toggleDay = (d: number) => {
    const next = f.dias.includes(d) ? f.dias.filter((x) => x !== d) : [...f.dias, d].sort();
    set({ dia: next.length && next.length < 7 ? next.join(",") : null });
  };
  const setHour = (which: "de" | "ate", v: string) => {
    const a = which === "de" ? v : f.horaDe == null ? "" : String(f.horaDe);
    const b = which === "ate" ? v : f.horaAte == null ? "" : String(f.horaAte);
    if (a === "" && b === "") return set({ h: null });
    set({ h: `${a === "" ? 0 : a}-${b === "" ? 23 : b}` });
  };

  // Chips dos filtros ligados (cada um sai com um toque).
  const chips: { k: string; label: string; clear: Record<string, null> }[] = [];
  if (f.preset === "custom") chips.push({ k: "data", label: rangeLabel, clear: { de: null, ate: null, p: null } });
  if (f.dias.length) chips.push({ k: "dia", label: f.dias.map((d) => WEEKDAYS[d]).join(", "), clear: { dia: null } });
  if (f.horaDe != null) chips.push({ k: "h", label: `${String(f.horaDe).padStart(2, "0")}h–${String(f.horaAte).padStart(2, "0")}h59`, clear: { h: null } });
  if (f.uf) chips.push({ k: "uf", label: f.uf, clear: { uf: null, cidade: null } });
  if (f.cidade) chips.push({ k: "cidade", label: f.cidade, clear: { cidade: null } });
  if (f.pg) chips.push({ k: "pg", label: f.pg === "pix" ? "Pix" : "Cartão", clear: { pg: null } });
  if (f.prod) chips.push({ k: "prod", label: products.find((p) => p.value === f.prod)?.label ?? "Produto", clear: { prod: null } });
  if (f.cupom) chips.push({ k: "cupom", label: f.cupom === "-" ? "Sem cupom" : f.cupom, clear: { cupom: null } });

  const clearAll = { p: null, de: null, ate: null, dia: null, h: null, uf: null, cidade: null, pg: null, prod: null, cupom: null };

  const [more, setMore] = useState(false);
  const extraCount = chips.filter((c) => c.k !== "data").length;

  return (
    <section aria-label="Filtros do painel" className="mb-4 rounded-md border border-line bg-surface p-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="no-scrollbar flex max-w-full overflow-x-auto rounded-[10px] border border-line-strong max-md:w-full md:flex-wrap md:overflow-hidden md:rounded-sm" role="group" aria-label="Período">
          {PRESETS.filter((p) => p.id !== "custom").map((p) => (
            <button key={p.id} type="button" onClick={() => preset(p.id)} aria-pressed={f.preset === p.id}
              className={cx("mono h-9 shrink-0 whitespace-nowrap px-2.5 text-[11px] uppercase tracking-[0.06em] text-fg-3 hover:text-fg md:h-8", f.preset === p.id && "bg-surface-3 text-fg")}>
              {p.label}
            </button>
          ))}
        </div>
        <div className="flex min-w-0 items-center gap-1.5 max-md:w-full" role="group" aria-label="Intervalo personalizado">
          <span className="eyebrow shrink-0">de</span>
          <input type="date" aria-label="Data inicial" value={f.preset === "custom" ? f.de ?? f.ate ?? "" : ""} max={f.ate ?? undefined}
            onChange={(e) => set({ de: e.target.value || null, p: null })} className={cx(sel, "w-[138px] max-md:min-w-0 max-md:flex-1")} />
          <span className="eyebrow shrink-0">até</span>
          <input type="date" aria-label="Data final" value={f.preset === "custom" ? f.ate ?? f.de ?? "" : ""} min={f.de ?? undefined}
            onChange={(e) => set({ ate: e.target.value || null, p: null })} className={cx(sel, "w-[138px] max-md:min-w-0 max-md:flex-1")} />
        </div>
        <span className="mono ml-auto text-[11px] text-fg-3 max-md:w-full">{rangeLabel} · comparado ao período anterior</span>
      </div>

      {/* Celular: o resto dos filtros fica recolhido (mostra quantos estão ativos) */}
      <button type="button" onClick={() => setMore((x) => !x)} aria-expanded={more}
        className="mt-3 flex h-10 w-full items-center justify-between rounded-[10px] border border-line-strong px-3 text-[13px] text-fg-2 md:hidden">
        <span>Mais filtros{extraCount ? <span className="ml-1.5 rounded-xs bg-surface-3 px-1.5 text-fg">{extraCount}</span> : null}</span>
        <span className="text-fg-3">{more ? "fechar" : "abrir"}</span>
      </button>
      <div className={cx("mt-3 grid grid-cols-2 gap-2 md:grid md:grid-cols-4 xl:grid-cols-8", !more && "max-md:hidden")}>
        <div className="col-span-2 min-w-0">
          <p className="eyebrow mb-1">Dia da semana</p>
          <div className="flex overflow-hidden rounded-[10px] border border-line-strong md:rounded-sm" role="group" aria-label="Dia da semana">
            {WEEKDAYS.map((d, i) => (
              <button key={d} type="button" onClick={() => toggleDay(i)} aria-pressed={f.dias.includes(i)}
                className={cx("mono h-10 min-w-0 flex-1 text-[10.5px] uppercase text-fg-3 hover:text-fg md:h-8", f.dias.includes(i) && "bg-signal text-signal-ink hover:text-signal-ink")}>
                {d}
              </button>
            ))}
          </div>
        </div>
        <label className="min-w-0">
          <span className="eyebrow mb-1 block">Hora · de</span>
          <select className={sel} value={f.horaDe ?? ""} onChange={(e) => setHour("de", e.target.value)}>
            <option value="">qualquer</option>
            {HOURS.map((h) => <option key={h} value={h}>{String(h).padStart(2, "0")}h</option>)}
          </select>
        </label>
        <label className="min-w-0">
          <span className="eyebrow mb-1 block">Hora · até</span>
          <select className={sel} value={f.horaAte ?? ""} onChange={(e) => setHour("ate", e.target.value)}>
            <option value="">qualquer</option>
            {HOURS.map((h) => <option key={h} value={h}>{String(h).padStart(2, "0")}h59</option>)}
          </select>
        </label>
        <label className="min-w-0">
          <span className="eyebrow mb-1 block">Estado</span>
          <select className={sel} value={f.uf ?? ""} onChange={(e) => set({ uf: e.target.value || null, cidade: null })}>
            <option value="">Todos</option>
            {ufs.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label className="min-w-0">
          <span className="eyebrow mb-1 block">Cidade</span>
          <select className={sel} value={f.cidade ?? ""} onChange={(e) => {
            const [city, uf] = e.target.value.split("|");
            set({ cidade: city || null, ...(uf ? { uf } : {}) });
          }}>
            <option value="">Todas</option>
            {f.cidade && !cities.some((c) => c.value.split("|")[0] === f.cidade) && <option value={f.cidade}>{f.cidade}</option>}
            {cities.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label className="min-w-0">
          <span className="eyebrow mb-1 block">Pagamento</span>
          <select className={sel} value={f.pg ?? ""} onChange={(e) => set({ pg: e.target.value || null })}>
            <option value="">Todos</option>
            <option value="pix">Pix</option>
            <option value="card">Cartão</option>
          </select>
        </label>
        <label className="min-w-0">
          <span className="eyebrow mb-1 block">Produto</span>
          <select className={sel} value={f.prod ?? ""} onChange={(e) => set({ prod: e.target.value || null })}>
            <option value="">Todos</option>
            {products.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label className="min-w-0">
          <span className="eyebrow mb-1 block">Cupom</span>
          <select className={sel} value={f.cupom ?? ""} onChange={(e) => set({ cupom: e.target.value || null })}>
            <option value="">Todos</option>
            <option value="-">Sem cupom</option>
            {coupons.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
      </div>

      {chips.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="eyebrow">Filtros ativos</span>
          {chips.map((c) => (
            <button key={c.k} type="button" onClick={() => set(c.clear)} aria-label={`Remover filtro ${c.label}`}
              className="flex h-7 max-w-full items-center gap-1 rounded-xs border border-line-strong bg-surface-2 px-2 text-[11.5px] text-fg hover:bg-surface-3">
              <span className="truncate">{c.label}</span><X size={12} className="shrink-0 text-fg-3" />
            </button>
          ))}
          <button type="button" onClick={() => set(clearAll)} className="eyebrow ml-1 hover:text-fg">limpar tudo</button>
        </div>
      )}
    </section>
  );
}
