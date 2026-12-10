import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { dateTime, num } from "@/lib/format";
import { Chip, Empty, LinkButton, Stat, inspectorWrap, th, td, cx } from "@/components/ui";
import { snapshot } from "@/lib/loja/store";
import { couponUse } from "@/lib/loja/metrics";
import { brl } from "@/lib/loja/types";
import { discountName, discountStatus, DSTATUS, eligibilityLabel, METHOD_LABEL, requirementLabel, toInput, valueLabel, type DiscountStatus } from "@/lib/loja/discounts";
import { LojaError, ModeChip } from "../parts";
import { DiscountEditor } from "./DiscountEditor";
import { ActiveSwitch } from "./ActiveSwitch";

export const metadata = { title: "Loja · Descontos" };
type SP = Record<string, string | undefined>;

const TABS: { id: "" | DiscountStatus; label: string }[] = [
  { id: "", label: "Todos" }, { id: "active", label: "Ativos" }, { id: "scheduled", label: "Agendados" },
  { id: "expired", label: "Expirados" }, { id: "exhausted", label: "Esgotados" }, { id: "inactive", label: "Inativos" },
];

function href(sp: SP, patch: SP) {
  const n = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...sp, ...patch })) if (v) n.set(k, v);
  return `?${n}`;
}

const period = (from: string | null, to: string | null) => {
  const d = (iso: string) => dateTime(iso).replace(/\/\d{4}/, "");
  if (!from && !to) return "sem prazo";
  return `${from ? d(from) : "já"} → ${to ? d(to) : "sem fim"}`;
};

export default async function Descontos({ searchParams }: { searchParams: Promise<SP> }) {
  const a = await requirePerm("loja.dashboard.read");
  const sp = await searchParams;
  let snap;
  try {
    snap = await snapshot();
  } catch (e) {
    return <LojaError error={e} />;
  }
  // Com banco grava em loja.coupons; no modo local, no .data/loja.json da loja de teste. Nos dois casos vale na hora no checkout.
  const canEdit = a.perms.has("loja.catalog.manage");
  const use = couponUse(snap.orders);
  const now = Date.now();
  const all = snap.coupons
    .map((c) => ({ c, st: discountStatus(c, now), u: use.get(c.code) ?? { orders: 0, cents: 0 } }))
    .sort((x, y) => (y.c.createdAt ?? "").localeCompare(x.c.createdAt ?? "") || x.c.code.localeCompare(y.c.code));
  const list = all.filter((x) => !sp.s || x.st === sp.s);
  const count = (s: string) => (s ? all.filter((x) => x.st === s).length : all.length);
  const paidWith = all.reduce((n, x) => n + x.u.orders, 0);
  const revenue = all.reduce((n, x) => n + x.u.cents, 0);
  const discounted = snap.orders.filter((o) => o.couponCode && (o.status === "paid" || o.status === "delivered")).reduce((n, o) => n + o.discountCents, 0);

  const editing = canEdit && sp.editar ? snap.coupons.find((c) => c.code === sp.editar) : undefined;
  const copying = canEdit && sp.copiar ? snap.coupons.find((c) => c.code === sp.copiar) : undefined;
  const creating = canEdit && sp.novo === "1";
  const open = editing || copying || creating;
  const products = snap.products.filter((p) => p.status !== "archived").map((p) => ({ id: p.id, name: p.name, categorySlug: p.categorySlug, status: p.status }));
  const closeHref = href(sp, { editar: undefined, copiar: undefined, novo: undefined });

  return (
    <div className="flex h-full min-h-0">
      <div className="min-w-0 flex-1 overflow-y-auto p-4 md:p-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div className="max-md:w-full">
            <p className="eyebrow max-md:hidden">Loja · Descontos</p>
            <h1 className="mt-1 text-[20px] font-semibold tracking-tight">Descontos</h1>
            <p className="mt-1 max-w-2xl text-fg-2">Códigos digitados no checkout ou descontos automáticos, aplicados sozinhos quando as condições batem. Um desconto por pedido. Link pronto para divulgar um código: <span className="mono">loja/checkout?cupom=CÓDIGO</span>.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 max-md:w-full">
            <ModeChip mode={snap.mode} />
            {canEdit && <LinkButton variant="primary" href={href(sp, { novo: "1", editar: undefined, copiar: undefined })} prefetch={false}>Criar desconto</LinkButton>}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <Stat label="Ativos agora" value={num(count("active"))} hint="Ativos, dentro do período e com usos disponíveis." />
          <Stat label="Agendados" value={num(count("scheduled"))} hint="Ativos, mas o início ainda não chegou." />
          <Stat label="Pedidos pagos com desconto" value={num(paidWith)} hint="Pedidos pagos ou retirados que usaram algum desconto." />
          <Stat label="Receita com desconto" value={brl(revenue)} signal hint={`Total dos pedidos pagos que usaram desconto, já com o desconto. Descontos concedidos (inclui o Pix desses pedidos): ${brl(discounted)}.`} />
        </div>

        <div className="no-scrollbar -mx-4 mt-4 flex gap-1 overflow-x-auto px-4 md:mx-0 md:px-0" role="tablist" aria-label="Situação">
          {TABS.map((t) => {
            const on = (sp.s ?? "") === t.id;
            return (
              <Link key={t.id} role="tab" aria-selected={on} href={href(sp, { s: t.id || undefined })} scroll={false}
                className={cx("mono flex h-8 shrink-0 items-center gap-1.5 rounded-sm px-2.5 text-[11px] uppercase tracking-[0.06em]", on ? "bg-surface-3 text-fg" : "text-fg-3 hover:text-fg")}>
                {t.label}<span className="num text-fg-3">{count(t.id)}</span>
              </Link>
            );
          })}
        </div>

        <section className="mt-2 rounded-md border border-line bg-surface">
          {/* Colunas pela largura do próprio quadro: saem Método, Requisito e Período, Pedidos pagos, Aplica a. */}
          <div className="@container/lista overflow-x-auto">
            <table className="w-full min-w-[420px]">
              <thead>
                <tr>
                  <th className={th}>Desconto</th>
                  <th className={cx(th, "@max-6xl/lista:hidden")}>Método</th>
                  <th className={th}>Valor</th>
                  <th className={cx(th, "@max-3xl/lista:hidden")}>Aplica a</th>
                  <th className={cx(th, "@max-5xl/lista:hidden")}>Requisito</th>
                  <th className={cx(th, "text-right @max-2xl/lista:hidden")}>Usos</th>
                  <th className={cx(th, "@max-5xl/lista:hidden")}>Período</th>
                  <th className={cx(th, "text-right @max-4xl/lista:hidden")}>Pedidos pagos</th>
                  <th className={cx(th, "text-right @max-[520px]/lista:hidden")}>Receita</th>
                  <th className={th}>Status</th>
                  {canEdit && <th className={th} />}
                </tr>
              </thead>
              <tbody>
                {list.map(({ c, st, u }) => {
                  const on = sp.editar === c.code;
                  return (
                    <tr key={c.code} className={cx("hover:bg-surface-2", on && "bg-surface-2")}>
                      <td className={`${td} max-w-[240px]`}>
                        {canEdit ? (
                          <Link href={href(sp, { editar: c.code, copiar: undefined, novo: undefined })} scroll={false} className="block truncate hover:underline">
                            <span className={cx(c.method === "code" ? "mono font-medium" : "font-medium")}>{discountName(c)}</span>
                          </Link>
                        ) : <span className={cx("block truncate", c.method === "code" ? "mono font-medium" : "font-medium")}>{discountName(c)}</span>}
                        {c.method === "code" && c.title && <span className="block truncate text-[11.5px] text-fg-3">{c.title}</span>}
                      </td>
                      <td className={`${td} text-fg-2 @max-6xl/lista:hidden`}>{METHOD_LABEL[c.method]}</td>
                      <td className={`${td} num`}>{valueLabel(c)}</td>
                      <td className={`${td} max-w-[180px] truncate text-fg-2 @max-3xl/lista:hidden`}>{eligibilityLabel(c, snap.products, snap.categories)}</td>
                      <td className={`${td} text-fg-3 @max-5xl/lista:hidden`}>{requirementLabel(c)}{c.oncePerCustomer ? " · 1 por CPF" : ""}</td>
                      <td className={`${td} num text-right @max-2xl/lista:hidden`}>{num(c.uses)}{c.maxUses != null && <span className="text-fg-3">/{num(c.maxUses)}</span>}</td>
                      <td className={`${td} mono text-[11px] text-fg-3 @max-5xl/lista:hidden`}>{period(c.startsAt, c.expiresAt)}</td>
                      <td className={`${td} num text-right @max-4xl/lista:hidden`}>{num(u.orders)}</td>
                      <td className={`${td} num text-right @max-[520px]/lista:hidden`}>{brl(u.cents)}</td>
                      <td className={td}>
                        <span className="flex items-center gap-1">
                          {canEdit && <ActiveSwitch code={c.code} active={c.active} name={discountName(c)} />}
                          <Chip tone={DSTATUS[st].tone}>{DSTATUS[st].label}</Chip>
                          {!c.combinesWithPix && <Chip tone="outline" className="@max-3xl/lista:hidden">sem Pix</Chip>}
                        </span>
                      </td>
                      {canEdit && (
                        <td className={`${td} text-right`}>
                          <Link href={href(sp, { copiar: c.code, editar: undefined, novo: undefined })} scroll={false} className="eyebrow hover:text-fg">duplicar</Link>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!list.length && (
            <Empty title={all.length ? "Nenhum desconto nessa situação." : "Nenhum desconto ainda."}>
              {canEdit && !all.length ? <p>Crie um código (ex.: VOLTA10) ou um desconto automático.</p> : null}
            </Empty>
          )}
        </section>
        {snap.mode === "local" && <p className="mt-3 text-fg-3">Modo local: os descontos ficam no arquivo da loja de teste (<span className="mono">.data/loja.json</span>) e valem na hora no checkout local.</p>}
        {!a.perms.has("loja.catalog.manage") && <p className="mt-3 text-fg-3">Para criar ou editar descontos é preciso a permissão de catálogo da loja.</p>}
      </div>

      {open && (
        <div className={inspectorWrap}>
          <DiscountEditor
            key={editing?.code ?? (copying ? `copy-${copying.code}` : "new")}
            initial={toInput(editing ?? copying ?? null, !!copying)}
            existing={editing ? { code: editing.code, uses: editing.uses, active: editing.active, status: discountStatus(editing, now), createdAt: editing.createdAt, updatedAt: editing.updatedAt } : null}
            copyOf={copying ? discountName(copying) : null}
            products={products}
            categories={snap.categories}
            closeHref={closeHref}
            copyHref={editing ? href(sp, { copiar: editing.code, editar: undefined }) : null}
          />
        </div>
      )}
    </div>
  );
}
