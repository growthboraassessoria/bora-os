"use client";
// Edição de preço, visibilidade e estoque por tamanho.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { Button, cx, inputCls } from "@/components/ui";
import { useStepUp } from "@/components/useStepUp";
import { savePrice, saveProductStatus, saveStock } from "../actions";

export function StockCell({ variantId, stock, canEdit }: { variantId: string; stock: number; canEdit: boolean }) {
  const [v, setV] = useState(String(stock));
  const [state, setState] = useState<"idle" | "ok" | string>("idle");
  const [busy, start] = useTransition();
  const router = useRouter();
  if (!canEdit) return <span className="num">{stock}</span>;
  const dirty = v !== String(stock);
  const save = () => start(async () => {
    const r = await saveStock(variantId, Number(v));
    if (!r.ok) return setState(r.error);
    setState("ok");
    router.refresh();
  });
  return (
    <span className="inline-flex items-center justify-end gap-1">
      <input value={v} onChange={(e) => { setV(e.target.value.replace(/\D/g, "").slice(0, 4)); setState("idle"); }} onKeyDown={(e) => e.key === "Enter" && dirty && save()}
        inputMode="numeric" aria-label="Estoque disponível" className={cx(inputCls, "num !h-8 !w-16 text-right md:!h-7")} title={state !== "idle" && state !== "ok" ? state : undefined} />
      {dirty ? <Button variant="primary" onClick={save} disabled={busy || v === ""} className="h-8 px-2 md:h-7">Salvar</Button> : state === "ok" ? <Check size={14} className="text-signal-text" /> : <span className="w-[14px]" />}
      {state !== "idle" && state !== "ok" && <span className="sr-only">{state}</span>}
    </span>
  );
}

export function PriceForm({ productId, cents, canEdit, local }: { productId: string; cents: number; canEdit: boolean; local: boolean }) {
  const [v, setV] = useState((cents / 100).toFixed(2).replace(".", ","));
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const stepUp = useStepUp();
  const value = Math.round(Number(v.replace(/\./g, "").replace(",", ".")) * 100);
  const dirty = value !== cents;
  if (!canEdit) return null;
  const save = () => start(async () => {
    setMsg(null);
    const r = await savePrice(productId, value);
    if (stepUp(r)) return;
    if (!r.ok) return setMsg(r.error);
    setMsg("Preço salvo. A loja atualiza em até 1 minuto.");
    router.refresh();
  });
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="eyebrow">Preço R$</span>
      <input value={v} onChange={(e) => setV(e.target.value.replace(/[^\d,.]/g, ""))} disabled={local} inputMode="decimal" aria-label="Preço" className={cx(inputCls, "num !h-8 !w-24 text-right md:!h-7")} />
      {dirty && <Button variant="primary" onClick={save} disabled={busy || !value} className="h-8 px-2 md:h-7">Salvar</Button>}
      {local && <span className="text-[11.5px] text-fg-3">preço editável com o banco ligado</span>}
      {msg && <span className="text-[11.5px] text-fg-2">{msg}</span>}
    </div>
  );
}

export function StatusToggle({ productId, active, canEdit, local }: { productId: string; active: boolean; canEdit: boolean; local: boolean }) {
  const [busy, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();
  if (!canEdit || local) return null;
  return (
    <span className="flex items-center gap-2">
      <Button variant={active ? "secondary" : "primary"} disabled={busy} onClick={() => start(async () => {
        const r = await saveProductStatus(productId, !active);
        if (!r.ok) return setErr(r.error);
        router.refresh();
      })}>{active ? "Ocultar da loja" : "Mostrar na loja"}</Button>
      {err && <span className="text-danger">{err}</span>}
    </span>
  );
}
