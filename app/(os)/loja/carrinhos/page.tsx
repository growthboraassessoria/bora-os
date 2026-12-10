import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { requirePerm } from "@/lib/auth";
import { ago, dateTime, num, pct } from "@/lib/format";
import { Chip, Empty, Stat, inspectorWrap, th, td, cx } from "@/components/ui";
import { lojaMode, lojaUrl } from "@/lib/loja/store";
import { listCheckouts, getCheckout, recoveryUrl } from "@/lib/loja/checkouts";
import { cartMetrics, cartSit, cartValue, CART_SIT, hasContact, isAbandoned, originLabel, safeCheckout, STEP_LABEL } from "@/lib/loja/carts";
import { brl } from "@/lib/loja/types";
import { Items, LojaError, ModeChip } from "../parts";
import { CartInspector } from "./CartInspector";

export const metadata = { title: "Loja · Carrinhos abandonados" };
type SP = Record<string, string | undefined>;

const PERIODS = [
  { id: "24h", label: "24 h", ms: 86400_000 },
  { id: "7d", label: "7 dias", ms: 7 * 86400_000 },
  { id: "30d", label: "30 dias", ms: 30 * 86400_000 },
  { id: "todos", label: "Todos", ms: null },
] as const;
const PAGE = 50;

function href(sp: SP, patch: SP) {
  const n = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...sp, ...patch })) if (v) n.set(k, v);
  return `?${n}`;
}

function Tabs({ sp, k, value, options }: { sp: SP; k: string; value: string; options: { id: string; label: string }[] }) {
  return (
    <div className="flex h-10 overflow-hidden rounded-[10px] border border-line-strong md:h-8 md:rounded-sm" role="group">
      {options.map((o) => (
        <Link key={o.id} href={href(sp, { [k]: o.id, page: undefined, id: undefined })} scroll={false}
          className={cx("mono flex items-center px-2.5 text-[11px] uppercase tracking-[0.06em] text-fg-3 hover:text-fg max-md:flex-1 max-md:justify-center", value === o.id && "bg-surface-3 text-fg")}>
          {o.label}
        </Link>
      ))}
    </div>
  );
}

export default async function Carrinhos({ searchParams }: { searchParams: Promise<SP> }) {
  const a = await requirePerm("loja.orders.read");
  const sp = await searchParams;
  const mode = lojaMode();
  const period = PERIODS.find((p) => p.id === sp.p) ?? PERIODS[1];
  const contactOnly = sp.c !== "todos";
  const now = Date.now();
  let all;
  try {
    all = await listCheckouts(period.ms ? new Date(now - period.ms).toISOString() : null);
  } catch (e) {
    return <LojaError error={e} />;
  }
  const m = cartMetrics(all, now);
  const list = all.filter((c) => isAbandoned(c, now) && (!contactOnly || hasContact(c)));
  const page = Math.max(1, Number(sp.page) || 1);
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const rows = list.slice((page - 1) * PAGE, page * PAGE).map(safeCheckout);
  let selected = sp.id ? all.find((c) => c.id === sp.id) : undefined;
  if (sp.id && !selected) selected = (await getCheckout(sp.id).catch(() => null)) ?? undefined;

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="border-b border-line p-4 md:px-6">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <div className="shrink-0">
              <p className="eyebrow max-md:hidden">Loja · Carrinhos abandonados</p>
              <h1 className="mt-1 text-[20px] font-semibold tracking-tight">Carrinhos abandonados</h1>
              <p className="mt-0.5 max-w-2xl text-fg-3">Sacolas sem pedido e paradas há mais de 30 minutos. Mande o link de recuperação: ele remonta a sacola na loja.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 max-md:w-full">
              <ModeChip mode={mode} />
              <Tabs sp={sp} k="c" value={contactOnly ? "contato" : "todos"} options={[{ id: "contato", label: "Com contato" }, { id: "todos", label: "Todos" }]} />
              <Tabs sp={sp} k="p" value={period.id} options={PERIODS.map((p) => ({ id: p.id, label: p.label }))} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <Stat label="Carrinhos abandonados" value={num(m.abandoned)} hint="Sem pedido e sem atividade há mais de 30 min, com atividade no período (com ou sem contato)." />
            <Stat label="Valor abandonado" value={brl(m.abandonedCents)} hint="Soma do total desses carrinhos." />
            <Stat label="Taxa de abandono" value={pct(m.rate, 0)} hint={`Checkouts com contato que não viraram pedido (${num(m.lost)}) ÷ checkouts com contato (${num(m.withContact)}). Os que ainda estão em andamento ficam de fora.`} />
            <Stat label="Recuperados" value={num(m.recovered)} signal hint={`Abriram o link de recuperação no período. ${num(m.recoveredOrders)} viraram pedido.`} />
          </div>
        </div>

        {mode === "local" ? (
          <div className="p-4 md:px-6"><Empty title="Disponível só com a loja ligada ao banco.">No modo local a loja de teste não grava checkouts.</Empty></div>
        ) : (
          <>
            {/* Celular */}
            <ul className="divide-y divide-line overflow-y-auto md:hidden">
              {rows.map((c) => {
                const st = CART_SIT[cartSit(c)];
                return (
                  <li key={c.id}>
                    <Link href={href(sp, { id: c.id })} scroll={false} className={cx("press flex items-center gap-3 px-4 py-3", sp.id === c.id && "bg-surface-2")}>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-[15px] font-medium">{c.name || c.email || c.phone || "Sem contato"}</span>
                          <span className="num shrink-0 text-[13px]">{brl(cartValue(c))}</span>
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] text-fg-3">
                          <span className="mono">{ago(c.updatedAt)}</span>
                          <Chip tone={st.tone}>{st.label}</Chip>
                          <Items items={c.lines} />
                        </span>
                      </span>
                      <ChevronRight size={16} className="shrink-0 text-fg-3" />
                    </Link>
                  </li>
                );
              })}
            </ul>

            {/* Computador. Colunas pela largura da própria lista: saem Origem, depois Cupom, depois Etapa. */}
            <div className="@container/lista hidden min-h-0 flex-1 overflow-auto md:block">
              <table className="w-full min-w-[620px]">
                <thead className="sticky top-0 z-10 bg-bg">
                  <tr>
                    <th className={th}>Quando</th>
                    <th className={cx(th, "@max-3xl/lista:hidden")}>Etapa</th>
                    <th className={th}>Contato</th>
                    <th className={th}>Itens</th>
                    <th className={`${th} text-right`}>Valor</th>
                    <th className={cx(th, "@max-4xl/lista:hidden")}>Cupom</th>
                    <th className={cx(th, "@max-5xl/lista:hidden")}>Origem</th>
                    <th className={th}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c) => {
                    const st = CART_SIT[cartSit(c)];
                    return (
                      <tr key={c.id} className={cx("hover:bg-surface-2", sp.id === c.id && "bg-surface-2")}>
                        <td className={`${td} mono text-[11px] text-fg-3`} title={dateTime(c.updatedAt)}>
                          <Link href={href(sp, { id: c.id })} scroll={false} className="hover:text-fg">{ago(c.updatedAt)}</Link>
                        </td>
                        <td className={`${td} @max-3xl/lista:hidden`}><StepDots step={c.step} /></td>
                        <td className={`${td} max-w-[260px] @max-4xl/lista:max-w-[200px]`}>
                          <Link href={href(sp, { id: c.id })} scroll={false} className="block truncate hover:underline">{c.name || <span className="text-fg-3">sem nome</span>}</Link>
                          <span className="mono block truncate text-[10.5px] text-fg-3">{[c.email, c.phone, c.cpf].filter(Boolean).join(" · ") || "sem contato"}</span>
                        </td>
                        <td className={`${td} max-w-[240px]`}><Items items={c.lines} /></td>
                        <td className={`${td} num text-right`}>{brl(cartValue(c))}</td>
                        <td className={`${td} mono text-[11px] text-fg-2 @max-4xl/lista:hidden`}>{c.couponCode ?? <span className="text-fg-3">—</span>}</td>
                        <td className={`${td} max-w-[160px] truncate text-fg-3 @max-5xl/lista:hidden`}>{originLabel(c.utm)}</td>
                        <td className={td}><Chip tone={st.tone}>{st.label}</Chip></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!rows.length && <Empty title="Nenhum carrinho abandonado nesse filtro.">{contactOnly ? "Veja também os carrinhos sem contato (Todos)." : null}</Empty>}
            </div>
            {!rows.length && <div className="md:hidden"><Empty title="Nenhum carrinho abandonado nesse filtro." /></div>}

            <div className="flex h-12 shrink-0 items-center justify-between border-t border-line px-4 md:h-11 md:px-6">
              <p className="mono text-[11px] text-fg-3">{num(list.length)} carrinhos · página {page} de {pages}</p>
              <div className="flex gap-1">
                <Link aria-disabled={page <= 1} href={href(sp, { page: String(page - 1) })} scroll={false} className={cx("rounded-sm border border-line-strong px-2.5 py-1 text-[12px]", page <= 1 && "pointer-events-none opacity-40")}>Anterior</Link>
                <Link aria-disabled={page >= pages} href={href(sp, { page: String(page + 1) })} scroll={false} className={cx("rounded-sm border border-line-strong px-2.5 py-1 text-[12px]", page >= pages && "pointer-events-none opacity-40")}>Próxima</Link>
              </div>
            </div>
          </>
        )}
      </div>

      {selected && (
        <div className={inspectorWrap}>
          <CartInspector
            key={selected.id + (selected.contactedAt ?? "")}
            cart={safeCheckout(selected)}
            recoveryUrl={recoveryUrl(selected.token)}
            closeHref={href(sp, { id: undefined })}
            imageBase={lojaUrl()}
            perms={{ pii: a.perms.has("loja.orders.pii") }}
          />
        </div>
      )}
    </div>
  );
}

function StepDots({ step }: { step: keyof typeof STEP_LABEL }) {
  const order = ["cart", "contact", "pickup", "payment"] as const;
  const n = order.indexOf(step);
  return (
    <span className="inline-flex items-center gap-2">
      <span className="flex gap-0.5" aria-hidden>
        {order.map((s, i) => <span key={s} className={cx("h-1.5 w-3 rounded-xs", i <= n ? "bg-active" : "bg-surface-3")} />)}
      </span>
      <span className="text-fg-2">{STEP_LABEL[step]}</span>
    </span>
  );
}
