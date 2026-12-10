"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, cx, inputCls } from "@/components/ui";
import { useStepUp } from "@/components/useStepUp";
import { brl } from "@/lib/loja/types";
import { ALL_BRANDS, BRAND_NAMES, DEFAULT_RULES, installmentsFor, type PaymentRules } from "@/lib/loja/payment-rules";
import { savePaymentRules } from "./actions";

type Msg = { ok: boolean; text: string } | null;

function Toggle({ on, onChange, disabled, label }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
      className={cx("relative h-6 w-11 shrink-0 rounded-full border transition-colors disabled:opacity-50", on ? "border-signal bg-signal" : "border-line-strong bg-surface-2")}>
      <span className={cx("absolute top-0.5 size-[18px] rounded-full transition-all", on ? "left-[22px] bg-signal-ink" : "left-0.5 bg-fg-3")} />
    </button>
  );
}

function Block({ title, desc, on, onToggle, canEdit, children }: { title: string; desc: string; on: boolean; onToggle: (v: boolean) => void; canEdit: boolean; children: React.ReactNode }) {
  return (
    <section className="rounded-md border border-line">
      <div className="flex items-start justify-between gap-4 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <p className="font-medium text-fg">{title}</p>
          <p className="text-[12px] text-fg-3">{desc}</p>
        </div>
        <Toggle on={on} onChange={onToggle} disabled={!canEdit} label={`Ligar ${title}`} />
      </div>
      <div className={cx("grid gap-3 px-4 py-4 md:grid-cols-2", !on && "pointer-events-none opacity-45")}>{children}</div>
    </section>
  );
}

const num = (v: string) => (v === "" ? NaN : Number(v.replace(",", ".")));

export function RulesForm({ initial, canEdit }: { initial: PaymentRules; canEdit: boolean }) {
  const [r, setR] = useState<PaymentRules>(initial);
  const [minReais, setMinReais] = useState(String(initial.minInstallmentCents / 100));
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const stepUp = useStepUp();
  const set = <K extends keyof PaymentRules>(k: K, v: PaymentRules[K]) => { setR((x) => ({ ...x, [k]: v })); setMsg(null); };

  const errors = useMemo(() => {
    const e: Partial<Record<keyof PaymentRules | "none", string>> = {};
    if (!r.pixEnabled && !r.cardEnabled) e.none = "Deixe pelo menos uma forma de pagamento ligada.";
    if (!(r.pixDiscountPct >= 0 && r.pixDiscountPct <= 30)) e.pixDiscountPct = "De 0 a 30%.";
    if (!(r.pixExpiresMinutes >= 10 && r.pixExpiresMinutes <= 60)) e.pixExpiresMinutes = "De 10 a 60 minutos.";
    if (!(r.maxInstallments >= 1 && r.maxInstallments <= 12)) e.maxInstallments = "De 1 a 12.";
    const m = num(minReais);
    if (!(m >= 5 && m <= 1000)) e.minInstallmentCents = "De R$ 5 a R$ 1.000.";
    if (r.cardEnabled && !r.brands.length) e.brands = "Escolha pelo menos uma bandeira.";
    if (!/^[A-Za-z0-9 ]{1,13}$/.test(r.statementDescriptor.trim())) e.statementDescriptor = "Até 13 letras, números ou espaço.";
    return e;
  }, [r, minReais]);
  const invalid = Object.keys(errors).length > 0;
  const changed = JSON.stringify({ ...r, minInstallmentCents: Math.round(num(minReais) * 100) }) !== JSON.stringify(initial);

  // Exemplo com as peças da pré-venda (Camiseta R$ 100 e Cropped R$ 120) e a sacola das duas.
  const preview = useMemo(() => {
    const rules = { ...r, minInstallmentCents: Math.round((num(minReais) || 0) * 100) || 1 };
    return [10000, 12000, 22000].map((cents) => {
      const inst = installmentsFor(cents, rules);
      const pix = Math.round(cents * (1 - rules.pixDiscountPct / 100));
      return { cents, inst, pix };
    });
  }, [r, minReais]);

  const submit = () => start(async () => {
    setMsg(null);
    if (invalid) return setMsg({ ok: false, text: "Confira os campos destacados." });
    const res = await savePaymentRules({ ...r, statementDescriptor: r.statementDescriptor.trim().toUpperCase(), minInstallmentCents: Math.round(num(minReais) * 100) });
    if (stepUp(res)) return;
    if (!res.ok) return setMsg({ ok: false, text: res.error });
    setR(res.data!.rules);
    setMinReais(String(res.data!.rules.minInstallmentCents / 100));
    setMsg({ ok: true, text: "Regras salvas. A loja aplica em até 15 segundos." });
    router.refresh();
  });

  const intField = (k: "pixDiscountPct" | "pixExpiresMinutes" | "maxInstallments", suffix: string) => (
    <div className="relative">
      <input type="number" inputMode="numeric" className={cx(inputCls, "pr-14")} value={Number.isNaN(r[k]) ? "" : r[k]} disabled={!canEdit}
        onChange={(e) => set(k, e.target.value === "" ? NaN : Math.round(Number(e.target.value)))} />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[12px] text-fg-3">{suffix}</span>
    </div>
  );

  return (
    <div className="grid gap-4">
      <Block title="Pix" desc="QR Code e copia e cola pela Pagar.me, com aprovação na hora." on={r.pixEnabled} onToggle={(v) => set("pixEnabled", v)} canEdit={canEdit}>
        <Field label="Desconto no Pix" hint="Sobre os produtos, depois do cupom (se o cupom combinar com o Pix)." error={errors.pixDiscountPct}>{intField("pixDiscountPct", "%")}</Field>
        <Field label="Validade do QR Code" hint="As peças ficam reservadas por até 60 minutos." error={errors.pixExpiresMinutes}>{intField("pixExpiresMinutes", "min")}</Field>
      </Block>

      <Block title="Cartão de crédito" desc="Checkout transparente: o cartão vira token direto na Pagar.me." on={r.cardEnabled} onToggle={(v) => set("cardEnabled", v)} canEdit={canEdit}>
        <Field label="Parcelas sem juros (máximo)" hint="De 1 a 12. 1 = só à vista." error={errors.maxInstallments}>{intField("maxInstallments", "x")}</Field>
        <Field label="Parcela mínima" hint="Valor menor que isso reduz o número de parcelas." error={errors.minInstallmentCents}>
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[12px] text-fg-3">R$</span>
            <input inputMode="decimal" className={cx(inputCls, "pl-9")} value={minReais} disabled={!canEdit} onChange={(e) => { setMinReais(e.target.value.replace(/[^0-9.,]/g, "")); setMsg(null); }} />
          </div>
        </Field>
        <Field label="Bandeiras aceitas" error={errors.brands} className="md:col-span-2">
          <div className="flex flex-wrap gap-1.5">
            {ALL_BRANDS.map((b) => {
              const on = r.brands.includes(b);
              return (
                <button key={b} type="button" disabled={!canEdit} aria-pressed={on}
                  onClick={() => set("brands", on ? r.brands.filter((x) => x !== b) : ALL_BRANDS.filter((x) => x === b || r.brands.includes(x)))}
                  className={cx("h-8 rounded-sm border px-3 text-[13px] transition-colors", on ? "border-fg-3 bg-surface-2 text-fg" : "border-line text-fg-3 line-through decoration-fg-3/60 hover:bg-surface-2")}>
                  {on ? "✓ " : ""}{BRAND_NAMES[b]}
                </button>
              );
            })}
          </div>
        </Field>
        <Field label="Nome na fatura do cartão" hint={`${r.statementDescriptor.trim().length}/13 · como aparece no extrato do cliente.`} error={errors.statementDescriptor} className="md:col-span-2">
          <input className={cx(inputCls, "mono uppercase")} maxLength={13} value={r.statementDescriptor} disabled={!canEdit} onChange={(e) => set("statementDescriptor", e.target.value.toUpperCase().replace(/[^A-Z0-9 ]/g, ""))} />
        </Field>
      </Block>

      <section className="rounded-md border border-line px-4 py-3">
        <p className="eyebrow">Como fica na loja</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {preview.map((p) => (
            <div key={p.cents} className="rounded-sm border border-line bg-bg px-3 py-2">
              <p className="num text-[18px] font-medium">{brl(p.cents)}</p>
              <p className="text-[12px] text-fg-2">
                {r.cardEnabled ? (p.inst.n > 1 ? `${p.inst.n}x de ${brl(p.inst.each)}` : "Cartão à vista") : "Sem cartão"}
              </p>
              <p className="text-[12px] text-fg-2">{r.pixEnabled ? `Pix ${brl(p.pix)}` : "Sem Pix"}</p>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11.5px] text-fg-3">Camiseta, Cropped e as duas juntas, sem cupom.</p>
      </section>

      {errors.none ? <p className="text-[12px] text-danger">{errors.none}</p> : null}
      {canEdit ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" onClick={submit} disabled={busy || invalid || !changed}>{busy ? "Salvando…" : "Salvar regras"}</Button>
          <Button variant="ghost" disabled={busy} onClick={() => { setR(DEFAULT_RULES); setMinReais(String(DEFAULT_RULES.minInstallmentCents / 100)); setMsg(null); }}>Voltar ao padrão</Button>
          <span className="text-[11.5px] text-fg-3">Pede o código do autenticador.</span>
          {msg ? <p className={cx("w-full text-[12px]", msg.ok ? "text-fg-2" : "text-danger")}>{msg.text}</p> : null}
        </div>
      ) : (
        <p className="text-fg-3">Só quem tem a permissão de catálogo da loja altera as regras.</p>
      )}
    </div>
  );
}
