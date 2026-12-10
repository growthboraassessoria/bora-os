"use client";
// Balcão do evento: acha o pedido (QR do passe, ID, nome ou CPF), mostra as peças grandes e confirma a entrega.
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, QrCode, Search, X } from "lucide-react";
import { Scanner } from "@/app/operador/Scanner";
import { Button, Chip, cx, inputCls } from "@/components/ui";
import { dateTime, num } from "@/lib/format";
import { brl, pickupPerson, STATUS, type SafeOrder } from "@/lib/loja/types";
import { Items } from "../parts";
import { confirmPickup, lookupPickup } from "../actions";

type Stats = { toPickup: number; today: number; pickedUp: number; sold: number; pieces: number };

export function Balcao({ stats }: { stats: Stats }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SafeOrder[] | null>(null);
  const [sel, setSel] = useState<SafeOrder | null>(null);
  const [note, setNote] = useState("");
  const [withNote, setWithNote] = useState(false);
  const [scan, setScan] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<SafeOrder | null>(null);
  const [busy, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const search = useCallback((term: string) => start(async () => {
    setErr(null);
    setDone(null);
    if (!term.trim()) { setHits(null); setSel(null); return; }
    const r = await lookupPickup(term);
    if (!r.ok) { setErr(r.error); return; }
    const list = r.data ?? [];
    setHits(list);
    setSel(list.length === 1 ? list[0] : null);
  }), []);

  useEffect(() => {
    const t = setTimeout(() => { if (q.trim().length >= 3) search(q); }, 350);
    return () => clearTimeout(t);
  }, [q, search]);

  const onScan = useCallback((text: string) => { setScan(false); setQ(text); search(text); }, [search]);

  const reset = () => { setQ(""); setHits(null); setSel(null); setDone(null); setNote(""); setWithNote(false); setErr(null); setTimeout(() => input.current?.focus(), 50); };

  const confirm = () => sel && start(async () => {
    setErr(null);
    const r = await confirmPickup(sel.id, withNote ? note : undefined);
    if (!r.ok) { setErr(r.error); return; }
    setDone(sel);
    setSel(null);
    setHits(null);
    router.refresh();
  });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-md border border-line bg-surface px-3 py-2.5"><p className="eyebrow">A retirar</p><p className="num mt-1 text-[22px] leading-none">{num(stats.toPickup)}</p><p className="mono mt-1 text-[10.5px] text-fg-3">{num(stats.pieces)} peças</p></div>
        <div className="rounded-md border border-line bg-surface px-3 py-2.5"><p className="eyebrow">Hoje</p><p className="num mt-1 text-[22px] leading-none text-signal-text">{num(stats.today)}</p><p className="mono mt-1 text-[10.5px] text-fg-3">retiradas</p></div>
        <div className="rounded-md border border-line bg-surface px-3 py-2.5"><p className="eyebrow">Total</p><p className="num mt-1 text-[22px] leading-none">{num(stats.pickedUp)}<span className="text-fg-3">/{num(stats.sold)}</span></p><p className="mono mt-1 text-[10.5px] text-fg-3">pedidos pagos</p></div>
      </div>

      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-3" />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && search(q)} autoFocus
            className={cx(inputCls, "h-14 md:h-12 !pl-9 text-[16px]")} placeholder="ID BR-…, nome ou CPF" aria-label="Buscar pedido" autoComplete="off" spellCheck={false} inputMode="text" />
          {q && <button onClick={reset} className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full text-fg-3 hover:bg-surface-2" aria-label="Limpar"><X size={16} /></button>}
        </div>
        <Button variant="primary" onClick={() => setScan(true)} className="h-14 md:h-12 px-4 text-[14px]"><QrCode size={18} /> Ler QR</Button>
      </div>

      {err && <p className="rounded-sm border border-danger/40 bg-danger-soft px-3 py-2 text-danger">{err}</p>}

      {done && (
        <div className="rounded-md border border-signal/50 bg-signal-soft p-6 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-signal text-signal-ink"><Check size={28} /></span>
          <p className="mt-3 text-[18px] font-semibold">Entregue!</p>
          <p className="mt-1 text-fg-2"><span className="mono">{done.code}</span> · entregue para {pickupPerson(done).name}</p>
          <div className="mt-3 flex justify-center"><Items items={done.items} /></div>
          <Button variant="primary" onClick={reset} className="mt-5 h-12 px-6 text-[14px]">Próximo</Button>
        </div>
      )}

      {hits && !sel && !done && (
        hits.length ? (
          <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-surface">
            {hits.map((o) => (
              <li key={o.id}>
                <button onClick={() => setSel(o)} className="press flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium">{pickupPerson(o).name}{o.pickupName ? <span className="font-normal text-fg-3"> · retira por {o.name}</span> : null}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12px] text-fg-3"><span className="mono text-fg-2">{o.code}</span> · CPF {pickupPerson(o).cpf} <Items items={o.items} /></span>
                  </span>
                  <Chip tone={STATUS[o.status].tone}>{STATUS[o.status].short}</Chip>
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="rounded-md border border-line bg-surface px-4 py-6 text-center text-fg-2">Nenhum pedido encontrado. Confira o ID no passe ou busque pelo CPF com 11 dígitos.</p>
      )}

      {sel && !done && (
        <div className="overflow-hidden rounded-md border border-line-strong bg-surface">
          <div className={cx("px-4 py-2.5 text-[13px] font-medium", sel.status === "paid" ? "bg-signal text-signal-ink" : sel.status === "delivered" ? "bg-warning-soft text-warning" : "bg-danger-soft text-danger")}>
            {sel.status === "paid" && "Pago · pode entregar"}
            {sel.status === "delivered" && `Já retirado em ${dateTime(sel.pickedUpAt)}${sel.pickedUpBy ? ` por ${sel.pickedUpBy}` : ""}. Não entregue de novo.`}
            {sel.status === "pending" && "Pagamento não confirmado. Não entregue as peças."}
            {(sel.status === "canceled" || sel.status === "refunded") && `${STATUS[sel.status].label}. Não entregue as peças.`}
          </div>
          <div className="space-y-4 p-4 md:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="eyebrow">{sel.pickupName ? "Quem retira (indicado na compra)" : "Quem retira · o comprador"}</p>
                <p className="mt-1 text-[22px] font-semibold leading-tight">{pickupPerson(sel).name}</p>
                <p className="mt-1 text-fg-2">CPF {pickupPerson(sel).cpf} · confira no documento</p>
                {sel.pickupName && <p className="mt-1 text-[12.5px] text-fg-3">Comprado por {sel.name} · CPF {sel.cpf}</p>}
              </div>
              <div className="shrink-0 text-right">
                <p className="mono text-[18px] font-semibold tracking-wider">{sel.code}</p>
                <p className="mono text-[11px] text-fg-3">#{sel.number} · {brl(sel.totalCents)}</p>
              </div>
            </div>
            <Items items={sel.items} big />
            {sel.status === "paid" && (
              <>
                {withNote ? (
                  <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={300} placeholder="Ex.: trocou M por G (ajuste o estoque depois)" className={cx(inputCls, "h-auto py-2")} autoFocus />
                ) : (
                  <button onClick={() => setWithNote(true)} className="text-[12.5px] text-fg-3 underline underline-offset-4 hover:text-fg">Trocou tamanho ou tem observação?</button>
                )}
                <Button variant="primary" onClick={confirm} disabled={busy} className="h-14 w-full text-[16px] md:h-12">
                  <Check size={18} /> {busy ? "Confirmando…" : "Confirmar retirada"}
                </Button>
              </>
            )}
            <button onClick={() => { setSel(null); if (hits && hits.length <= 1) reset(); }} className="text-[12.5px] text-fg-3 hover:text-fg">← voltar</button>
          </div>
        </div>
      )}

      {scan && <Scanner onResult={onScan} onClose={() => setScan(false)} title="Ler passe de retirada" hint="Enquadra o QR do passe (tela de obrigado ou e-mail) no quadrado." />}
    </div>
  );
}
