"use client";
// Seleção de vários pedidos na lista e avanço de etapa em massa (ex.: marcar 20 como separados).
import { createContext, useContext, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, cx } from "@/components/ui";
import { ACTION_TARGET, BULK_ACTIONS, stTone, type StageAction } from "@/lib/loja/etapas";
import { advanceOrders } from "@/app/(os)/loja/pedidos/etapas-actions";

type Ctx = { sel: Set<string>; toggle: (id: string) => void; setMany: (ids: string[], on: boolean) => void; clear: () => void };
const C = createContext<Ctx | null>(null);

export function BulkProvider({ children }: { children: React.ReactNode }) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const v = useMemo<Ctx>(() => ({
    sel,
    toggle: (id) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; }),
    setMany: (ids, on) => setSel((s) => { const n = new Set(s); for (const id of ids) if (on) n.add(id); else n.delete(id); return n; }),
    clear: () => setSel(new Set()),
  }), [sel]);
  return <C.Provider value={v}>{children}</C.Provider>;
}

const box = "h-4 w-4 shrink-0 cursor-pointer accent-[var(--signal)]";

export function BulkCheck({ id, label }: { id: string; label: string }) {
  const c = useContext(C);
  if (!c) return null;
  return <input type="checkbox" className={box} checked={c.sel.has(id)} onChange={() => c.toggle(id)} onClick={(e) => e.stopPropagation()} aria-label={`Selecionar ${label}`} />;
}

/** Marca/desmarca todos os pedidos da página que podem andar na linha. */
export function BulkAll({ ids }: { ids: string[] }) {
  const c = useContext(C);
  if (!c || !ids.length) return null;
  const all = ids.every((id) => c.sel.has(id));
  return <input type="checkbox" className={box} checked={all} onChange={() => c.setMany(ids, !all)} aria-label="Selecionar todos os pedidos pagos desta página" />;
}

export function BulkBar() {
  const c = useContext(C);
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();
  if (!c) return null;
  const n = c.sel.size;
  if (!n && !msg) return null;

  const run = (action: StageAction, done: string) => start(async () => {
    setMsg(null);
    const r = await advanceOrders([...c.sel], action);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    const { done: ok, skipped } = r.data!;
    const left = skipped.length ? ` ${skipped.length} ficaram de fora: ${skipped.slice(0, 4).map((s) => `${s.code} (${s.error.replace(/\.$/, "")})`).join(", ")}${skipped.length > 4 ? "…" : ""}.` : "";
    setMsg({ ok: !skipped.length, text: `${ok} ${ok === 1 ? "pedido" : "pedidos"} ${done}.${left}` });
    c.clear();
    router.refresh();
  });

  return (
    <div className="z-20 shrink-0 border-t border-line bg-surface px-4 py-2 max-md:sticky max-md:bottom-0 md:px-6" role="region" aria-label="Ações em massa">
      {n > 0 && (
        <div className="no-scrollbar flex items-center gap-1.5 max-md:-mx-4 max-md:overflow-x-auto max-md:px-4 md:flex-wrap">
          <p className="mono mr-1 shrink-0 text-[11px] uppercase tracking-[0.06em] text-fg"><span className="num text-signal-text">{n}</span> {n === 1 ? "selecionado" : "selecionados"}</p>
          {BULK_ACTIONS.map((a) => (
            // Cada botão na cor da estação para onde o pedido vai.
            <Button key={a.action} onClick={() => run(a.action, a.done)} disabled={busy} className={cx(stTone(ACTION_TARGET[a.action]), "shrink-0 border-(--st)/50! hover:bg-(--st)/10!")} title={a.label}>
              <span className="h-2 w-2 shrink-0 rounded-xs bg-(--st)" aria-hidden />
              <span className="md:hidden">{a.short}</span><span className="max-md:hidden">{busy ? "Salvando…" : a.label}</span>
            </Button>
          ))}
          <Button variant="ghost" className="shrink-0" onClick={() => { c.clear(); setMsg(null); }} disabled={busy}>Limpar</Button>
        </div>
      )}
      {msg && <p className={cx("mt-1 text-[12px]", msg.ok ? "text-fg-2" : "text-warning")} role="status">{msg.text} {!n && <button className="ml-1 text-fg-3 underline" onClick={() => setMsg(null)}>ok</button>}</p>}
    </div>
  );
}
