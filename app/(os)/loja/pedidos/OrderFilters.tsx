"use client";
// Busca e filtros dos pedidos (na URL) e exportação.
import { useEffect, useState, useTransition } from "react";
import { Download, Search } from "lucide-react";
import { useSetParam } from "@/components/builder/Filters";
import { Button, cx, inputCls } from "@/components/ui";
import { useStepUp } from "@/components/useStepUp";
import { STATUS_FILTERS } from "@/lib/loja/types";
import { exportOrders } from "../actions";

type Props = { sp: Record<string, string | undefined>; counts: Record<string, number>; products: { id: string; name: string }[]; canExport: boolean; periodLabel: string | null };

// Período da lista (criação do pedido, fuso de Brasília). Vazio = todo o período.
const PERIODS = [
  { id: "", label: "Todo o período" }, { id: "hoje", label: "Hoje" }, { id: "ontem", label: "Ontem" }, { id: "7d", label: "Últimos 7 dias" },
  { id: "30d", label: "Últimos 30 dias" }, { id: "90d", label: "Últimos 90 dias" }, { id: "mes", label: "Este mês" }, { id: "mes-passado", label: "Mês passado" },
  { id: "custom", label: "Escolher datas…" },
];

export function OrderFilters({ sp, counts, products, canExport, periodLabel }: Props) {
  const set = useSetParam();
  const [q, setQ] = useState(sp.q ?? "");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const stepUp = useStepUp();
  const [custom, setCustom] = useState(!!(sp.de || sp.ate));

  useEffect(() => {
    const t = setTimeout(() => { if ((sp.q ?? "") !== q) set({ q: q || null, page: null, id: null }); }, 300);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const doExport = () => start(async () => {
    setMsg(null);
    const r = await exportOrders({ q: sp.q, s: sp.s, m: sp.m, p: sp.p, de: sp.de, ate: sp.ate });
    if (stepUp(r)) return;
    if (!r.ok) return setMsg(r.error);
    const blob = new Blob([r.data!.csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `bora-store-pedidos-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    setMsg(`${r.data!.rows} pedidos exportados. Registrado na auditoria.`);
  });

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 items-center gap-2 md:flex md:flex-wrap">
        <div className="relative col-span-2 min-w-0 flex-1 md:min-w-[300px]">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-3" />
          <input value={q} onChange={(e) => setQ(e.target.value)} className={cx(inputCls, "!pl-8")} placeholder="ID (BR-…), nº, nome, CPF, e-mail ou telefone" aria-label="Buscar pedidos" autoComplete="off" spellCheck={false} />
        </div>
        <select value={custom ? "custom" : sp.p ?? ""} aria-label="Período"
          onChange={(e) => { const v = e.target.value; if (v === "custom") { setCustom(true); return; } setCustom(false); set({ p: v || null, de: null, ate: null, page: null, id: null }); }}
          className="h-10 md:h-8 rounded-[10px] md:rounded-sm border border-line-strong bg-surface px-2 text-[12px] text-fg">
          {PERIODS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
        {custom && (
          <div className="col-span-2 flex min-w-0 items-center gap-1.5" role="group" aria-label="Datas">
            <span className="eyebrow shrink-0">de</span>
            <input type="date" aria-label="Data inicial" value={sp.de ?? ""} max={sp.ate ?? undefined}
              onChange={(e) => set({ de: e.target.value || null, p: null, page: null, id: null })}
              className="h-10 min-w-0 flex-1 rounded-[10px] border border-line-strong bg-surface px-2 text-[12px] text-fg md:h-8 md:w-[140px] md:flex-none md:rounded-sm" />
            <span className="eyebrow shrink-0">até</span>
            <input type="date" aria-label="Data final" value={sp.ate ?? ""} min={sp.de ?? undefined}
              onChange={(e) => set({ ate: e.target.value || null, p: null, page: null, id: null })}
              className="h-10 min-w-0 flex-1 rounded-[10px] border border-line-strong bg-surface px-2 text-[12px] text-fg md:h-8 md:w-[140px] md:flex-none md:rounded-sm" />
          </div>
        )}
        <select value={sp.m ?? ""} onChange={(e) => set({ m: e.target.value || null, page: null })} aria-label="Pagamento" className="h-10 md:h-8 rounded-[10px] md:rounded-sm border border-line-strong bg-surface px-2 text-[12px] text-fg">
          <option value="">Pix e cartão</option>
          <option value="pix">Só Pix</option>
          <option value="card">Só cartão</option>
        </select>
        <select value={sp.pr ?? ""} onChange={(e) => set({ pr: e.target.value || null, page: null })} aria-label="Produto" className="h-10 md:h-8 rounded-[10px] md:rounded-sm border border-line-strong bg-surface px-2 text-[12px] text-fg">
          <option value="">Todos os produtos</option>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        {canExport && (
          <Button onClick={doExport} disabled={busy} className="max-md:col-span-2" title="Planilha com os dados dos compradores. Pede o código do autenticador.">
            <Download size={14} /> {busy ? "Gerando…" : "Exportar"}
          </Button>
        )}
      </div>
      <div className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4 md:mx-0 md:px-0" role="tablist" aria-label="Status">
        {STATUS_FILTERS.map((f) => {
          const on = (sp.s ?? "") === f.id;
          const n = counts[f.id || "all"] ?? 0;
          if (f.id === "atencao" && !n) return null;
          return (
            <button key={f.id} role="tab" aria-selected={on} onClick={() => set({ s: f.id || null, page: null, id: null })}
              className={cx("mono flex h-8 shrink-0 items-center gap-1.5 rounded-sm px-2.5 text-[11px] uppercase tracking-[0.06em]", on ? "bg-surface-3 text-fg" : "text-fg-3 hover:text-fg", f.id === "atencao" && "text-danger")}>
              {f.label}<span className="num text-fg-3">{n}</span>
            </button>
          );
        })}
      </div>
      {periodLabel && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="eyebrow">Período</span>
          <button type="button" onClick={() => { setCustom(false); set({ p: null, de: null, ate: null, page: null }); }} aria-label={`Remover período ${periodLabel}`}
            className="flex h-6 items-center gap-1 rounded-xs border border-line-strong bg-surface-2 px-2 text-[11.5px] text-fg hover:bg-surface-3">
            {periodLabel} <span className="text-fg-3">×</span>
          </button>
        </div>
      )}
      {msg && <p className="text-fg-2">{msg}</p>}
    </div>
  );
}
