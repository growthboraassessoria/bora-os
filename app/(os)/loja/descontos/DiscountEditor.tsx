"use client";
// Ficha do desconto no painel da direita, no espírito da Shopify: método, valor, elegibilidade, requisitos, limites, combinação e período.
import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RefreshCw, Search, X } from "lucide-react";
import { dateTime } from "@/lib/format";
import { Button, Chip, Field, cx, inputCls } from "@/components/ui";
import type { LCategory } from "@/lib/loja/types";
import { CODE_RE, DSTATUS, randomCode, type DiscountInput, type DiscountStatus } from "@/lib/loja/discounts";
import { removeDiscount, saveDiscount, setDiscountActive } from "./actions";

type P = { id: string; name: string; categorySlug: string; status: string };
type Existing = { code: string; uses: number; active: boolean; status: DiscountStatus; createdAt: string | null; updatedAt: string | null };

function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="flex h-10 overflow-hidden rounded-[10px] border border-line-strong md:h-8 md:rounded-sm" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} onClick={() => onChange(o.id)}
          className={cx("mono flex-1 px-2.5 text-[11px] uppercase tracking-[0.06em] text-fg-3 hover:text-fg", value === o.id && "bg-surface-3 text-fg")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Radio({ checked, onChange, children }: { checked: boolean; onChange: () => void; children: React.ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 py-1">
      <input type="radio" checked={checked} onChange={onChange} />
      <span className={checked ? "text-fg" : "text-fg-2"}>{children}</span>
    </label>
  );
}

function Check({ checked, onChange, children, hint }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-2 py-1">
      <input type="checkbox" className="mt-[3px]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className={checked ? "text-fg" : "text-fg-2"}>{children}</span>
        {hint && <span className="block text-[11.5px] text-fg-3">{hint}</span>}
      </span>
    </label>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-sm border border-line p-3">
      <p className="eyebrow mb-2">{title}</p>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

/** Lista com busca e caixas de seleção (produtos ou categorias). */
function Picker({ items, selected, onChange, empty }: { items: { id: string; label: string; sub?: string }[]; selected: string[]; onChange: (v: string[]) => void; empty: string }) {
  const [q, setQ] = useState("");
  const t = q.trim().toLowerCase();
  const shown = t ? items.filter((i) => i.label.toLowerCase().includes(t)) : items;
  const sel = new Set(selected);
  if (!items.length) return <p className="text-fg-3">{empty}</p>;
  return (
    <div className="rounded-sm border border-line-strong bg-bg">
      {items.length > 6 && (
        <div className="relative border-b border-line">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-3" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar" className="h-9 w-full bg-transparent pl-8 pr-2 text-[13px] outline-none md:h-8" />
        </div>
      )}
      <ul className="max-h-52 overflow-y-auto py-1">
        {shown.map((i) => (
          <li key={i.id}>
            <label className="flex cursor-pointer items-center gap-2 px-2.5 py-1.5 hover:bg-surface-2">
              <input type="checkbox" checked={sel.has(i.id)} onChange={(e) => onChange(e.target.checked ? [...selected, i.id] : selected.filter((x) => x !== i.id))} />
              <span className="min-w-0 flex-1 truncate">{i.label}</span>
              {i.sub && <span className="mono shrink-0 text-[10px] uppercase text-fg-3">{i.sub}</span>}
            </label>
          </li>
        ))}
      </ul>
      <p className="mono border-t border-line px-2.5 py-1.5 text-[10.5px] text-fg-3">{selected.length} selecionado{selected.length === 1 ? "" : "s"}</p>
    </div>
  );
}

const money = (v: string) => {
  const t = v.trim();
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const fmtR = (n: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(n);
const fmtLocal = (v: string) => (v ? dateTime(new Date(`${v}:00-03:00`).toISOString()) : "");

export function DiscountEditor({ initial, existing, copyOf, products, categories, closeHref, copyHref }: {
  initial: DiscountInput; existing: Existing | null; copyOf: string | null; products: P[]; categories: LCategory[]; closeHref: string; copyHref: string | null;
}) {
  const [f, setF] = useState<DiscountInput>(initial);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [busy, start] = useTransition();
  const router = useRouter();
  const set = <K extends keyof DiscountInput>(k: K, v: DiscountInput[K]) => setF((x) => ({ ...x, [k]: v }));
  const used = (existing?.uses ?? 0) > 0;
  const codeLocked = used && f.method === "code" && existing?.code === initial.code;
  // Ativar/desativar (aqui no topo ou na lista) grava na hora: o campo "Ativo" acompanha, para o "Salvar" não desfazer a troca.
  const savedActive = existing?.active;
  useEffect(() => {
    if (savedActive !== undefined) setF((x) => (x.active === savedActive ? x : { ...x, active: savedActive }));
  }, [savedActive]);

  const summary = useMemo(() => {
    const out: string[] = [];
    const val = f.kind === "percent" ? `${f.value || "?"}% de desconto` : f.kind === "fixed" ? `${money(f.value) ? fmtR(money(f.value)!) : "R$ ?"} de desconto` : "Frete grátis";
    const on = f.appliesTo === "all" ? "na sacola toda" : f.appliesTo === "products" ? `em ${f.productIds.length} ${f.productIds.length === 1 ? "produto" : "produtos"}` : `em ${f.categorySlugs.length} ${f.categorySlugs.length === 1 ? "categoria" : "categorias"}`;
    out.push(`${val} ${f.kind === "free_shipping" ? "" : on}`.trim());
    out.push(f.method === "code" ? `Cliente digita o código ${f.code || "…"}` : "Aplicado sozinho quando as condições batem");
    if (f.requirement === "subtotal" && money(f.minSubtotal)) out.push(`Pedido mínimo de ${fmtR(money(f.minSubtotal)!)}`);
    if (f.requirement === "quantity" && f.minQuantity) out.push(`Mínimo de ${f.minQuantity} ${f.minQuantity === "1" ? "peça" : "peças"}`);
    if (f.limitTotal && f.maxUses) out.push(`Até ${f.maxUses} ${f.maxUses === "1" ? "uso" : "usos"} no total`);
    if (f.oncePerCustomer) out.push("Uma vez por cliente (CPF)");
    out.push(f.combinesWithPix ? "Soma com o desconto do Pix" : "Não soma com o desconto do Pix");
    out.push(f.hasEnd && f.endsAt ? `De ${fmtLocal(f.startsAt)} até ${fmtLocal(f.endsAt)}` : `A partir de ${fmtLocal(f.startsAt)}, sem data de fim`);
    if (!f.active) out.push("Salvo como inativo");
    return out;
  }, [f]);

  const save = () => start(async () => {
    setMsg(null);
    const r = await saveDiscount(f);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setMsg({ ok: true, text: r.data!.created ? "Desconto criado." : "Desconto salvo." });
    if (r.data!.created || r.data!.code !== existing?.code) router.replace(`?editar=${encodeURIComponent(r.data!.code)}`, { scroll: false });
    router.refresh();
  });

  const toggle = () => start(async () => {
    if (!existing) return;
    setMsg(null);
    const r = await setDiscountActive(existing.code, !existing.active);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setMsg({ ok: true, text: existing.active ? "Desconto desativado." : "Desconto ativado." });
    router.refresh();
  });

  const remove = () => start(async () => {
    if (!existing) return;
    setMsg(null);
    const r = await removeDiscount(existing.code);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    if (r.data!.result === "deleted") {
      router.replace(closeHref, { scroll: false });
      router.refresh();
      return;
    }
    setConfirmDel(false);
    setMsg({ ok: true, text: "Esse desconto já foi usado, então foi desativado (os pedidos continuam ligados ao código)." });
    router.refresh();
  });

  const title = existing ? (initial.method === "code" ? initial.code : initial.title || "Desconto automático") : copyOf ? `Cópia de ${copyOf}` : "Novo desconto";

  return (
    <aside className="flex h-full w-full flex-col border-l border-line bg-surface md:w-[460px]" aria-label="Ficha do desconto">
      <header className="border-b border-line px-4 pb-3 pt-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="eyebrow">{existing ? `Desconto · ${existing.uses} ${existing.uses === 1 ? "uso" : "usos"}` : "Desconto · novo"}</p>
            <h2 className={cx("mt-1 truncate text-[20px] font-semibold", initial.method === "code" && existing && "mono tracking-wider")}>{title}</h2>
            {existing && <p className="mono text-[10.5px] text-fg-3">criado {dateTime(existing.createdAt)} · alterado {dateTime(existing.updatedAt)}</p>}
          </div>
          <Link href={closeHref} scroll={false} className="press grid h-10 w-10 shrink-0 place-items-center rounded-full text-fg-3 hover:bg-surface-2 hover:text-fg max-md:bg-surface-3" aria-label="Fechar"><X size={18} /></Link>
        </div>
        {existing && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Chip tone={DSTATUS[existing.status].tone}>{DSTATUS[existing.status].label}</Chip>
            <span className="ml-auto flex flex-wrap gap-1.5">
              {copyHref && <Link href={copyHref} scroll={false} className="press inline-flex h-10 items-center rounded-sm px-3 text-[12px] font-medium text-fg-2 hover:bg-surface-2 hover:text-fg md:h-8">Duplicar</Link>}
              <Button variant="secondary" onClick={toggle} disabled={busy}>{existing.active ? "Desativar" : "Ativar"}</Button>
              {!confirmDel && <Button variant="danger" onClick={() => setConfirmDel(true)} disabled={busy}>Excluir</Button>}
            </span>
          </div>
        )}
        {existing && confirmDel && (
          <div className="mt-2 rounded-sm border border-danger/40 bg-danger-soft p-3">
            <p className="text-fg">{used ? "Esse desconto já foi usado. Ele não pode ser apagado: será desativado." : "Excluir esse desconto de vez?"}</p>
            <div className="mt-2 flex justify-end gap-1.5">
              <Button variant="ghost" onClick={() => setConfirmDel(false)}>Voltar</Button>
              <Button variant="danger" onClick={remove} disabled={busy}>{used ? "Desativar" : "Excluir"}</Button>
            </div>
          </div>
        )}
      </header>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
        <Block title="Método">
          <Seg label="Método" value={f.method} onChange={(v) => set("method", v)} options={[{ id: "code", label: "Código de desconto" }, { id: "automatic", label: "Automático" }]} />
          {f.method === "code" ? (
            <>
              <Field label="Código" hint={codeLocked ? "Já usado: o código não muda. Duplique para criar outro." : "O cliente digita no checkout. 3 a 20 letras ou números."}
                error={f.code && !CODE_RE.test(f.code) ? "Use de 3 a 20 letras (A–Z) ou números." : undefined}>
                <div className="flex gap-1.5">
                  <input value={f.code} disabled={codeLocked} onChange={(e) => set("code", e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20))} className={cx(inputCls, "mono tracking-wider")} placeholder="VOLTA10" autoComplete="off" spellCheck={false} />
                  <Button type="button" variant="secondary" disabled={codeLocked} onClick={() => set("code", randomCode())} title="Gerar código aleatório"><RefreshCw size={13} /> Gerar</Button>
                </div>
              </Field>
              <Field label="Título interno (opcional)" hint="Só aparece aqui no OS. Ex.: Influenciadora Ana.">
                <input value={f.title} onChange={(e) => set("title", e.target.value.slice(0, 80))} className={inputCls} />
              </Field>
            </>
          ) : (
            <Field label="Título" hint="Aparece na sacola e no checkout. Ex.: Leve 2, ganhe 10%.">
              <input value={f.title} onChange={(e) => set("title", e.target.value.slice(0, 80))} className={inputCls} placeholder="Leve 2, ganhe 10%" />
            </Field>
          )}
        </Block>

        <Block title="Valor">
          <Seg label="Tipo" value={f.kind} onChange={(v) => set("kind", v)} options={[{ id: "percent", label: "Percentual" }, { id: "fixed", label: "Valor fixo" }, { id: "free_shipping", label: "Frete grátis" }]} />
          {f.kind !== "free_shipping" ? (
            <Field label={f.kind === "percent" ? "Desconto (%)" : "Desconto (R$)"} hint={f.kind === "fixed" ? "Sai do total dos itens elegíveis." : "Inteiro de 1 a 100."}>
              <div className="relative">
                <span className="mono pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[12px] text-fg-3">{f.kind === "percent" ? "%" : "R$"}</span>
                <input value={f.value} onChange={(e) => set("value", e.target.value.replace(f.kind === "percent" ? /[^0-9]/g : /[^0-9,.]/g, "").slice(0, 10))} inputMode={f.kind === "percent" ? "numeric" : "decimal"} className={cx(inputCls, "num !pl-9")} placeholder={f.kind === "percent" ? "10" : "20,00"} />
              </div>
            </Field>
          ) : (
            <p className="text-fg-3">Zera o frete do pedido. Na pré-venda com retirada no evento o frete já é zero; vale para quando houver entrega.</p>
          )}
          {f.kind !== "free_shipping" && (
            <div>
              <p className="eyebrow mb-1 mt-1">Aplica a</p>
              <Radio checked={f.appliesTo === "all"} onChange={() => set("appliesTo", "all")}>Toda a sacola</Radio>
              <Radio checked={f.appliesTo === "products"} onChange={() => set("appliesTo", "products")}>Produtos específicos</Radio>
              {f.appliesTo === "products" && (
                <Picker items={products.map((p) => ({ id: p.id, label: p.name, sub: p.status === "draft" ? "rascunho" : undefined }))} selected={f.productIds} onChange={(v) => set("productIds", v)} empty="Nenhum produto no catálogo." />
              )}
              <Radio checked={f.appliesTo === "categories"} onChange={() => set("appliesTo", "categories")}>Categorias</Radio>
              {f.appliesTo === "categories" && (
                <Picker items={categories.map((c) => ({ id: c.slug, label: c.name, sub: `${products.filter((p) => p.categorySlug === c.slug).length} prod.` }))} selected={f.categorySlugs} onChange={(v) => set("categorySlugs", v)} empty="Nenhuma categoria cadastrada." />
              )}
            </div>
          )}
        </Block>

        <Block title="Requisito mínimo">
          <Radio checked={f.requirement === "none"} onChange={() => set("requirement", "none")}>Nenhum</Radio>
          <Radio checked={f.requirement === "subtotal"} onChange={() => set("requirement", "subtotal")}>Valor mínimo da compra (R$)</Radio>
          {f.requirement === "subtotal" && (
            <input value={f.minSubtotal} onChange={(e) => set("minSubtotal", e.target.value.replace(/[^0-9,.]/g, "").slice(0, 10))} inputMode="decimal" className={cx(inputCls, "num")} placeholder="200,00" aria-label="Valor mínimo" />
          )}
          <Radio checked={f.requirement === "quantity"} onChange={() => set("requirement", "quantity")}>Quantidade mínima de peças</Radio>
          {f.requirement === "quantity" && (
            <input value={f.minQuantity} onChange={(e) => set("minQuantity", e.target.value.replace(/\D/g, "").slice(0, 3))} inputMode="numeric" className={cx(inputCls, "num")} placeholder="2" aria-label="Quantidade mínima" />
          )}
        </Block>

        <Block title="Limites de uso">
          <Check checked={f.limitTotal} onChange={(v) => set("limitTotal", v)} hint={existing ? `Usado ${existing.uses} ${existing.uses === 1 ? "vez" : "vezes"} até agora.` : undefined}>Limitar o total de usos</Check>
          {f.limitTotal && (
            <input value={f.maxUses} onChange={(e) => set("maxUses", e.target.value.replace(/\D/g, "").slice(0, 7))} inputMode="numeric" className={cx(inputCls, "num")} placeholder="100" aria-label="Total de usos" />
          )}
          <Check checked={f.oncePerCustomer} onChange={(v) => set("oncePerCustomer", v)} hint="A loja confere pelo CPF do comprador.">Uma vez por cliente</Check>
        </Block>

        <Block title="Combinações">
          <Check checked={f.combinesWithPix} onChange={(v) => set("combinesWithPix", v)} hint="O desconto do Pix (5%) entra por cima deste desconto.">Combina com o desconto do Pix</Check>
        </Block>

        <Block title="Período (horário de Brasília)">
          <Field label="Início">
            <input type="datetime-local" value={f.startsAt} onChange={(e) => set("startsAt", e.target.value)} className={cx(inputCls, "mono")} />
          </Field>
          <Check checked={f.hasEnd} onChange={(v) => setF((x) => ({ ...x, hasEnd: v, endsAt: v && !x.endsAt ? x.startsAt.slice(0, 10) + "T23:59" : x.endsAt }))}>Definir data de fim</Check>
          {f.hasEnd && (
            <Field label="Fim">
              <input type="datetime-local" value={f.endsAt} min={f.startsAt} onChange={(e) => set("endsAt", e.target.value)} className={cx(inputCls, "mono")} />
            </Field>
          )}
        </Block>

        <Block title="Status">
          <Check checked={f.active} onChange={(v) => set("active", v)} hint="Inativo não vale na loja, mesmo dentro do período.">Ativo</Check>
        </Block>

        <section className="rounded-sm border border-line-strong bg-bg p-3">
          <p className="eyebrow mb-2">Resumo</p>
          <ul className="space-y-1">
            {summary.map((t) => <li key={t} className="flex gap-2 text-fg-2"><span className="text-fg-3">·</span>{t}</li>)}
          </ul>
        </section>
      </div>

      <footer className="flex items-center gap-2 border-t border-line px-4 py-3 max-md:pb-[max(12px,env(safe-area-inset-bottom))]">
        {msg && <p className={cx("min-w-0 flex-1 text-[12px]", msg.ok ? "text-fg-2" : "text-danger")}>{msg.text}</p>}
        <span className="ml-auto flex gap-1.5">
          <Link href={closeHref} scroll={false} className="press inline-flex h-10 items-center rounded-sm px-3 text-[12px] font-medium text-fg-2 hover:bg-surface-2 hover:text-fg md:h-8">Fechar</Link>
          <Button variant="primary" onClick={save} disabled={busy}>{busy ? "Salvando…" : existing ? "Salvar" : "Criar desconto"}</Button>
        </span>
      </footer>
    </aside>
  );
}
