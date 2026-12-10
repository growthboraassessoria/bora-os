"use client";
// Configurações geridas do site BORA Triathlon 70.3. Cada seção salva sozinha, com versão (evita sobrescrever
// a edição de outra pessoa) e histórico. O site lê estes valores e cai no padrão do código se algo faltar.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, RotateCcw, X } from "lucide-react";
import { Button, Field, Panel, inputCls, cx } from "@/components/ui";
import { useStepUp } from "@/components/useStepUp";
import { TRI_DEFAULTS, TRI_SECTIONS, type CoachConfig, type CommercialConfig, type LinksConfig, type TriKey } from "@/lib/projetos/configs/bora-triathlon";
import { saveTriConfig } from "./actions";

type Meta = { version: number; updatedAt: string | null; updatedBy: string | null };
type Props<T> = { projectId: string; value: T; meta: Meta; canEdit: boolean };

const SITE_MSG: Record<string, string> = {
  ok: "Site avisado: a mudança já está no ar.",
  sem_config: "Salvo. O site atualiza sozinho em até 5 minutos.",
  erro: "Salvo, mas o site não respondeu ao aviso. Ele atualiza sozinho em até 5 minutos.",
};

function useSection<T>(key: TriKey, projectId: string, initial: T, meta: Meta) {
  const [v, setV] = useState<T>(initial);
  const [version, setVersion] = useState(meta.version);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const stepUp = useStepUp();
  const router = useRouter();
  const update = (fn: (x: T) => T) => {
    setV((x) => fn(structuredClone(x)));
    setDirty(true);
    setMsg(null);
  };
  const save = () =>
    start(async () => {
      const r = await saveTriConfig(projectId, key, v, version);
      if (stepUp(r)) return;
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      setVersion(r.data!.version);
      setDirty(false);
      setMsg({ ok: true, text: SITE_MSG[r.data!.site] ?? "Salvo." });
      router.refresh();
    });
  const reset = () => update(() => structuredClone(TRI_DEFAULTS[key]) as T);
  return { v, update, save, reset, busy, dirty, msg, version };
}

function Footer({ s, meta, canEdit }: { s: ReturnType<typeof useSection<unknown>>; meta: Meta; canEdit: boolean }) {
  return (
    <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4">
      {canEdit && (
        <>
          <Button variant="primary" disabled={s.busy || !s.dirty} onClick={s.save}>{s.busy ? "Salvando…" : "Salvar e publicar"}</Button>
          <Button variant="ghost" disabled={s.busy} onClick={s.reset} title="Volta os campos para o valor do código do site. Só vale depois de salvar.">
            <RotateCcw size={13} /> Padrão do código
          </Button>
        </>
      )}
      <span className={cx("text-[12px]", s.msg ? (s.msg.ok ? "text-fg-2" : "text-danger") : "text-fg-3")}>
        {s.msg?.text ?? (s.version ? `Versão ${s.version}${meta.updatedBy ? ` · ${meta.updatedBy}` : ""}${meta.updatedAt ? ` · ${dt(meta.updatedAt)}` : ""}` : "Usando o padrão do código do site (nada salvo ainda).")}
      </span>
    </div>
  );
}

function Toggle({ label, hint, on, onChange, disabled }: { label: string; hint?: string; on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={cx("flex min-h-10 cursor-pointer items-start gap-3 py-1.5", disabled && "cursor-default opacity-60")}>
      <input type="checkbox" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden className={cx("relative mt-0.5 h-[18px] w-8 shrink-0 rounded-full border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-active", on ? "border-active bg-active" : "border-line-strong bg-surface-3")}>
        <span className={cx("absolute top-[2px] h-3 w-3 rounded-full transition-all", on ? "left-[15px] bg-bg" : "left-[2px] bg-fg-3")} />
      </span>
      <span className="min-w-0">
        <span className="block text-[13px] text-fg">{label}</span>
        {hint && <span className="block text-[11.5px] text-fg-3">{hint}</span>}
      </span>
    </label>
  );
}

function Group({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return (
    <fieldset className="border-t border-line pt-4 first:border-0 first:pt-0">
      <legend className="eyebrow float-left mb-1 w-full">{title}</legend>
      {desc && <p className="clear-both mb-3 text-[12px] text-fg-3">{desc}</p>}
      <div className="clear-both">{children}</div>
    </fieldset>
  );
}

// ---------------------------------------------------------------- Comercial
export function CommercialEditor({ projectId, value, meta, canEdit }: Props<CommercialConfig>) {
  const s = useSection<CommercialConfig>("commercial", projectId, value, meta);
  const c = s.v;
  const ro = !canEdit;
  const num = (v: string) => (v.trim() === "" ? 0 : Number(v.replace(",", ".")));
  return (
    <Panel eyebrow={TRI_SECTIONS.commercial.label} title="Planos, oferta e pagamento">
      <p className="mb-4 text-[12.5px] text-fg-2">{TRI_SECTIONS.commercial.desc}</p>
      <div className="grid gap-5">
        <Group title="Publicação dos preços" desc="Preço só aparece no site com as duas chaves ligadas. Sem aprovação, o site mostra “consulte a equipe”.">
          <div className="grid gap-1 md:grid-cols-2">
            <Toggle label="Preços aprovados" hint="Valores conferidos pela diretoria." on={c.pricingApproved} disabled={ro} onChange={(v) => s.update((x) => ({ ...x, pricingApproved: v }))} />
            <Toggle label="Mostrar preços no site" on={c.pricingVisible} disabled={ro} onChange={(v) => s.update((x) => ({ ...x, pricingVisible: v }))} />
          </div>
        </Group>

        <Group title="Planos" desc="Valor mensal, valor à vista no Pix (deixe vazio se não houver) e o texto curto embaixo do preço.">
          <div className="grid gap-3">
            {c.plans.map((p, i) => (
              <div key={p.id} className="grid gap-2 rounded-sm border border-line p-3 md:grid-cols-[120px_110px_120px_1fr] md:items-end">
                <Field label="Plano">
                  <input value={p.name} disabled={ro} maxLength={30} onChange={(e) => s.update((x) => (x.plans[i].name = e.target.value, x))} className={inputCls} />
                </Field>
                <Field label="Mensal (R$)">
                  <input value={String(p.monthlyPrice)} disabled={ro} inputMode="decimal" onChange={(e) => s.update((x) => (x.plans[i].monthlyPrice = num(e.target.value), x))} className={cx(inputCls, "mono")} />
                </Field>
                <Field label="Pix à vista (R$)">
                  <input value={p.upfrontPix == null ? "" : String(p.upfrontPix)} disabled={ro} inputMode="decimal" placeholder="—" onChange={(e) => s.update((x) => (x.plans[i].upfrontPix = e.target.value.trim() === "" ? null : num(e.target.value), x))} className={cx(inputCls, "mono")} />
                </Field>
                <Field label="Texto abaixo do preço">
                  <input value={p.billingNote} disabled={ro} maxLength={80} onChange={(e) => s.update((x) => (x.plans[i].billingNote = e.target.value, x))} className={inputCls} />
                </Field>
                <Field label="Extras" hint="Separe com vírgula." className="md:col-span-3">
                  <input value={p.extras.join(", ")} disabled={ro} onChange={(e) => s.update((x) => (x.plans[i].extras = e.target.value.split(",").map((t) => t.trim()).filter(Boolean), x))} className={inputCls} />
                </Field>
                <label className="flex min-h-10 items-center gap-2 text-[12.5px] text-fg-2 md:min-h-8">
                  <input type="radio" name="highlight" checked={p.highlight} disabled={ro} onChange={() => s.update((x) => ({ ...x, plans: x.plans.map((q, j) => ({ ...q, highlight: j === i })) }))} className="accent-[var(--signal)]" />
                  Destaque
                </label>
              </div>
            ))}
          </div>
        </Group>

        <Group title="Benefícios do plano" desc="Só os aprovados aparecem no site.">
          <ul className="grid gap-2">
            {c.benefits.map((b, i) => (
              <li key={b.id} className="grid grid-cols-[1fr_auto_auto] items-center gap-2">
                <input value={b.label} disabled={ro} maxLength={60} aria-label="Benefício" onChange={(e) => s.update((x) => (x.benefits[i].label = e.target.value, x))} className={inputCls} />
                <label className="flex items-center gap-1.5 text-[12px] text-fg-2">
                  <input type="checkbox" checked={b.approved} disabled={ro} onChange={(e) => s.update((x) => (x.benefits[i].approved = e.target.checked, x))} /> aprovado
                </label>
                {!ro && (
                  <Button type="button" variant="ghost" aria-label="Tirar benefício" onClick={() => s.update((x) => ({ ...x, benefits: x.benefits.filter((_, j) => j !== i) }))}>
                    <X size={14} />
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {!ro && c.benefits.length < 12 && (
            <Button type="button" variant="ghost" className="mt-2" onClick={() => s.update((x) => ({ ...x, benefits: [...x.benefits, { id: `b${Date.now().toString(36)}`, label: "Novo benefício", approved: false }] }))}>
              <Plus size={14} /> Benefício
            </Button>
          )}
        </Group>

        <Group title="Black Friday" desc="A camada só entra no site com a campanha ligada, o desconto aprovado e dentro das datas.">
          <div className="grid gap-1 md:grid-cols-2">
            <Toggle label="Campanha ligada" on={c.blackFriday.enabled} disabled={ro} onChange={(v) => s.update((x) => (x.blackFriday.enabled = v, x))} />
            <Toggle label="Desconto aprovado" on={c.blackFriday.discountApproved} disabled={ro} onChange={(v) => s.update((x) => (x.blackFriday.discountApproved = v, x))} />
          </div>
          <div className="mt-2 grid gap-3 md:grid-cols-3">
            <Field label="Tipo de desconto">
              <select value={c.blackFriday.discountType} disabled={ro} onChange={(e) => s.update((x) => (x.blackFriday.discountType = e.target.value as "percent" | "amount", x))} className={inputCls}>
                <option value="percent">Percentual (%)</option>
                <option value="amount">Valor fixo (R$)</option>
              </select>
            </Field>
            <Field label="Valor do desconto">
              <input value={String(c.blackFriday.discountValue)} disabled={ro} inputMode="decimal" onChange={(e) => s.update((x) => (x.blackFriday.discountValue = num(e.target.value), x))} className={cx(inputCls, "mono")} />
            </Field>
            <Field label="Regra no Pix">
              <select value={c.blackFriday.pixRule} disabled={ro} onChange={(e) => s.update((x) => (x.blackFriday.pixRule = e.target.value as CommercialConfig["blackFriday"]["pixRule"], x))} className={inputCls}>
                <option value="not_defined">A definir</option>
                <option value="applies_to_upfront">Vale também à vista</option>
                <option value="monthly_only">Só no mensal</option>
              </select>
            </Field>
            <Field label="Começa em">
              <input type="datetime-local" value={toLocal(c.blackFriday.offerStartAt)} disabled={ro} onChange={(e) => s.update((x) => (x.blackFriday.offerStartAt = fromLocal(e.target.value), x))} className={inputCls} />
            </Field>
            <Field label="Termina em" hint="Vazio: sem data de fim.">
              <input type="datetime-local" value={toLocal(c.blackFriday.offerEndAt)} disabled={ro} onChange={(e) => s.update((x) => (x.blackFriday.offerEndAt = fromLocal(e.target.value), x))} className={inputCls} />
            </Field>
          </div>
        </Group>

        <Group title="Cupom do Gabriel" desc="Código usado no diagnóstico e no checkout. Fica gravado no lead para a atribuição.">
          <div className="grid gap-1 md:grid-cols-2">
            <Toggle label="Cupom ligado" on={c.coupon.enabled} disabled={ro} onChange={(v) => s.update((x) => (x.coupon.enabled = v, x))} />
            <Toggle label="Soma com a Black Friday" on={c.coupon.stackable} disabled={ro} onChange={(v) => s.update((x) => (x.coupon.stackable = v, x))} />
          </div>
          <div className="mt-2 grid gap-3 md:grid-cols-3">
            <Field label="Código">
              <input value={c.coupon.code} disabled={ro} maxLength={24} placeholder="GABRIEL113" onChange={(e) => s.update((x) => (x.coupon.code = e.target.value.toUpperCase(), x))} className={cx(inputCls, "mono uppercase")} />
            </Field>
            <Field label="Vale a partir de">
              <input type="datetime-local" value={toLocal(c.coupon.startAt)} disabled={ro} onChange={(e) => s.update((x) => (x.coupon.startAt = fromLocal(e.target.value), x))} className={inputCls} />
            </Field>
            <Field label="Vale até">
              <input type="datetime-local" value={toLocal(c.coupon.endAt)} disabled={ro} onChange={(e) => s.update((x) => (x.coupon.endAt = fromLocal(e.target.value), x))} className={inputCls} />
            </Field>
          </div>
        </Group>

        <Group title="Links de pagamento" desc="Checkout real de cada plano (https). Sem link, o botão do plano leva ao diagnóstico, nunca a um pagamento falso.">
          <div className="grid gap-3 md:grid-cols-2">
            {(["anual", "semestral", "trimestral", "mensal"] as const).map((k) => (
              <Field key={k} label={k}>
                <input value={c.checkoutUrls[k]} disabled={ro} inputMode="url" placeholder="https://" onChange={(e) => s.update((x) => (x.checkoutUrls[k] = e.target.value.trim(), x))} className={cx(inputCls, "mono")} />
              </Field>
            ))}
          </div>
        </Group>
      </div>
      <Footer s={s as never} meta={meta} canEdit={canEdit} />
    </Panel>
  );
}

// ---------------------------------------------------------------- Links
export function LinksEditor({ projectId, value, meta, canEdit }: Props<LinksConfig>) {
  const s = useSection<LinksConfig>("links", projectId, value, meta);
  const ro = !canEdit;
  const rows: { k: "teamWhatsapp" | "privacy" | "terms" | "boraIdLogin"; label: string; hint: string }[] = [
    { k: "teamWhatsapp", label: "WhatsApp da equipe", hint: "https://wa.me/55DDDNÚMERO. Sem ele, o resultado do diagnóstico não mostra o botão de conversa." },
    { k: "privacy", label: "Aviso de privacidade", hint: "Página oficial da BORA (https)." },
    { k: "terms", label: "Termos de uso", hint: "Página oficial da BORA (https)." },
    { k: "boraIdLogin", label: "Entrar com BORA ID", hint: "Fluxo de login do BORA ID usado na área do atleta." },
  ];
  return (
    <Panel eyebrow={TRI_SECTIONS.links.label} title="Contato e páginas legais">
      <p className="mb-4 text-[12.5px] text-fg-2">{TRI_SECTIONS.links.desc}</p>
      <div className="grid gap-3">
        {rows.map((r) => (
          <Field key={r.k} label={r.label} hint={r.hint}>
            <input value={s.v[r.k]} disabled={ro} inputMode="url" placeholder="https://" onChange={(e) => s.update((x) => ({ ...x, [r.k]: e.target.value.trim() }))} className={cx(inputCls, "mono")} />
          </Field>
        ))}
      </div>
      <Footer s={s as never} meta={meta} canEdit={canEdit} />
    </Panel>
  );
}

// ---------------------------------------------------------------- Treinador
export function CoachEditor({ projectId, value, meta, canEdit }: Props<CoachConfig>) {
  const s = useSection<CoachConfig>("coach", projectId, value, meta);
  const ro = !canEdit;
  return (
    <Panel eyebrow={TRI_SECTIONS.coach.label} title="Apresentação do Gabriel">
      <p className="mb-4 text-[12.5px] text-fg-2">{TRI_SECTIONS.coach.desc}</p>
      <ul className="grid gap-2">
        {s.v.bio.map((b, i) => (
          <li key={b.id} className="grid gap-2 rounded-sm border border-line p-3 md:grid-cols-[160px_1fr_auto_auto] md:items-center md:border-0 md:p-0">
            <input value={b.label} disabled={ro} maxLength={40} aria-label="Rótulo" onChange={(e) => s.update((x) => (x.bio[i].label = e.target.value, x))} className={inputCls} />
            <input value={b.value} disabled={ro} maxLength={140} aria-label="Fato" onChange={(e) => s.update((x) => (x.bio[i].value = e.target.value, x))} className={inputCls} />
            <label className="flex items-center gap-1.5 text-[12px] text-fg-2">
              <input type="checkbox" checked={b.verified} disabled={ro} onChange={(e) => s.update((x) => (x.bio[i].verified = e.target.checked, x))} /> confirmado
            </label>
            {!ro && (
              <Button type="button" variant="ghost" aria-label="Tirar fato" onClick={() => s.update((x) => ({ ...x, bio: x.bio.filter((_, j) => j !== i) }))}>
                <X size={14} />
              </Button>
            )}
          </li>
        ))}
      </ul>
      {!ro && s.v.bio.length < 10 && (
        <Button type="button" variant="ghost" className="mt-2" onClick={() => s.update((x) => ({ ...x, bio: [...x.bio, { id: `f${Date.now().toString(36)}`, label: "Fato", value: "", verified: false }] }))}>
          <Plus size={14} /> Fato
        </Button>
      )}
      <Footer s={s as never} meta={meta} canEdit={canEdit} />
    </Panel>
  );
}

// Datas: o site guarda ISO com -03:00 (Brasília não tem horário de verão desde 2019).
function toLocal(iso: string) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(d);
  return p.replace(" ", "T");
}
function fromLocal(v: string) {
  return v ? `${v}:00-03:00` : "";
}
function dt(iso: string) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date(iso));
}
