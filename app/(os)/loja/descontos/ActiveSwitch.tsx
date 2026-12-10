"use client";
// Ativa ou desativa o desconto direto na lista, com um clique. A loja passa a aceitar ou recusar o código na hora.
import { useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cx } from "@/components/ui";
import { setDiscountActive } from "./actions";

export function ActiveSwitch({ code, active, name }: { code: string; active: boolean; name: string }) {
  const [on, setOn] = useOptimistic(active);
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const flip = () => start(async () => {
    setErr(null);
    setOn(!active);
    const r = await setDiscountActive(code, !active);
    if (!r.ok) setErr(r.error);
    router.refresh();
  });
  return (
    <span className="inline-flex items-center gap-1.5">
      <button type="button" role="switch" aria-checked={on} aria-label={`${name}: ${on ? "ativo, desativar" : "inativo, ativar"}`}
        title={on ? "Ativo na loja · clique para desativar" : "Inativo · clique para ativar"} disabled={busy} onClick={flip}
        className={cx("relative h-5 w-9 shrink-0 rounded-full border transition-colors after:absolute after:-inset-2 disabled:opacity-60", on ? "border-signal bg-signal" : "border-line-strong bg-surface-2")}>
        <span className={cx("absolute top-px size-4 rounded-full transition-all", on ? "left-[17px] bg-signal-ink" : "left-px bg-fg-3")} />
      </button>
      {err && <span className="max-w-[200px] truncate text-[11px] text-danger" title={err}>{err}</span>}
    </span>
  );
}
