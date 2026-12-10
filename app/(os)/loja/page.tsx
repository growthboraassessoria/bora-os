import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { num, pct, ago } from "@/lib/format";
import { PageHead, Panel, Stat, Chip, Empty, th, td, cx } from "@/components/ui";
import { PainelFilters } from "@/components/loja/PainelFilters";
import { SalesMap } from "@/components/loja/SalesMap";
import { SalesChart } from "@/components/loja/Charts";
import { snapshot } from "@/lib/loja/store";
import { getSettings } from "@/lib/loja/settings";
import { abandonedLast24h } from "@/lib/loja/checkouts";
import { kpis, series, stockGrid, paymentMix, alerts, isSold } from "@/lib/loja/metrics";
import { matchesFilters, parseFilters, rangeOf, activeCount, type RawParams } from "@/lib/loja/filters";
import { normPlace, placeOf } from "@/lib/loja/geo";
import { mapData } from "@/lib/loja/map-data";
import { STATE_CAM } from "@/lib/geo/states";
import { brl, STATUS, METHOD } from "@/lib/loja/types";
import { lineStats } from "@/lib/loja/etapas";
import { ProcessLine } from "@/components/loja/ProcessLine";
import { LojaError, ModeChip } from "./parts";

export const metadata = { title: "Loja · Painel" };

export default async function LojaPainel({ searchParams }: { searchParams: Promise<RawParams> }) {
  const auth = await requirePerm("loja.dashboard.read");
  const sp = await searchParams;
  // Filtros na URL (data, dia da semana, hora, local, pagamento, produto, cupom): ver lib/loja/filters.ts.
  const f = parseFilters(sp);
  const period = rangeOf(f);
  // Loja aberta/fechada e carrinhos: se a migration 0029 faltar, os cards mostram "—" e o resto do painel segue.
  const [settings, carts] = await Promise.all([getSettings().catch(() => null), abandonedLast24h().catch(() => null)]);
  let snap;
  try {
    snap = await snapshot();
  } catch (e) {
    return <LojaError error={e} />;
  }
  const closed = settings?.status === "password";
  const canCarts = auth.perms.has("loja.orders.read");
  const { orders, products } = snap;
  // Pedidos que passam nos filtros (menos a data, que cada número aplica do seu jeito: pago no período, criado no período…).
  const fo = orders.filter((o) => matchesFilters(o, f));
  const k = kpis(fo, period.from, period.to);
  const grain = period.grain;
  const sales = series(fo, period.from, period.to, grain);
  // Grade e alertas olham o estoque de agora: não usam os filtros.
  const grid = stockGrid(orders, products).filter((g) => g.product.status === "active");
  const mix = paymentMix(fo, period.from, period.to);
  const warn = alerts(orders, grid);
  const recent = fo.slice(0, 8);
  const soldInRange = fo.filter((o) => isSold(o) && !!o.paidAt && o.paidAt >= period.from && o.paidAt <= period.to);
  const geoData = mapData(soldInRange);

  // Opções dos filtros (de todos os pedidos, para nunca sumir a opção escolhida).
  const ufCount = new Map<string, number>();
  const cityCount = new Map<string, { city: string; uf: string; n: number }>();
  for (const o of orders) {
    const pl = placeOf(o.geo);
    if (pl.uf) ufCount.set(pl.uf, (ufCount.get(pl.uf) ?? 0) + 1);
    if (pl.city && (!f.uf || pl.uf === f.uf)) {
      const key = `${pl.uf ?? ""}|${normPlace(pl.city)}`;
      const c = cityCount.get(key) ?? { city: pl.city, uf: pl.uf ?? "", n: 0 };
      c.n += 1;
      cityCount.set(key, c);
    }
  }
  const ufOpts = [...ufCount].sort((a, b) => a[0].localeCompare(b[0])).map(([uf, n]) => ({ value: uf, label: `${STATE_CAM[uf]?.name ?? uf} (${n})` }));
  const cityOpts = [...cityCount.values()].sort((a, b) => b.n - a.n || a.city.localeCompare(b.city)).slice(0, 300).map((c) => ({ value: `${c.city}|${c.uf}`, label: `${c.city}${c.uf ? ` · ${c.uf}` : ""} (${c.n})` }));
  const prodOpts = products.map((p) => ({ value: p.id, label: p.name }));
  const couponOpts = [...new Set(orders.map((o) => o.couponCode).filter((c): c is string => !!c))].sort().map((c) => ({ value: c, label: c }));
  const nFilters = activeCount(f);
  const pickupPct = k.soldAll ? (k.pickedUp / k.soldAll) * 100 : null;
  const mixMax = Math.max(1, ...mix.map((m) => m.cents));
  const line = lineStats(orders);

  return (
    <div className="p-4 md:p-6">
      <PageHead
        eyebrow="Loja · BORA Store"
        title="Painel"
        desc={`Vendas, pagamentos, retirada, mapa de compras e grade da pré-venda. Receita e pedidos pagos · ${period.label}${nFilters ? ` · ${nFilters} ${nFilters === 1 ? "filtro" : "filtros"}` : ""}, comparados ao período anterior.`}
        right={<ModeChip mode={snap.mode} />}
      />

      <PainelFilters f={f} rangeLabel={period.label} ufs={ufOpts} cities={cityOpts} products={prodOpts} coupons={couponOpts} />

      {warn.length > 0 && (
        <ul className="mb-4 grid gap-1.5">
          {warn.map((w) => (
            <li key={w.text}>
              <Link href={w.href ?? "#"} className={cx("flex items-center gap-2 rounded-sm border px-3 py-2 text-[12.5px]", w.tone === "danger" ? "border-danger/40 bg-danger-soft text-danger" : "border-warning/40 bg-warning-soft text-warning")}>
                <span className="mono text-[10px] uppercase tracking-[0.08em]">{w.tone === "danger" ? "Atenção" : "Aviso"}</span>
                <span className="text-fg">{w.text}</span>
                <span className="ml-auto shrink-0 whitespace-nowrap text-fg-3">abrir →</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4 xl:grid-cols-6">
        <Stat label="Receita" value={brl(k.revenue)} cur={k.revenue} prev={k.revenuePrev} signal hint="Total dos pedidos pagos (e retirados) no período, já com descontos." />
        <Stat label="Pedidos pagos" value={num(k.paid)} cur={k.paid} prev={k.paidPrev} hint="Pedidos com pagamento aprovado no período." />
        <Stat label="Ticket médio" value={k.ticket == null ? "—" : brl(k.ticket)} hint="Receita ÷ pedidos pagos." />
        <Stat label="Peças vendidas" value={num(k.pieces)} hint="Peças dos pedidos pagos no período." />
        <Stat label={`Aguardando · ${num(k.pendingCount)}`} value={brl(k.pendingCents)} hint="Pedidos com as peças reservadas, esperando o Pix ou o cartão. Vencem em 60 minutos." />
        <Stat label="Conversão" value={pct(k.conversion, 0)} hint="Pedidos criados no período que foram pagos." />
      </div>

      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <Link href={canCarts ? "/loja/carrinhos?p=24h" : "#"} aria-disabled={!canCarts} className={cx("flex min-w-0 items-center justify-between gap-3 rounded-md border border-line bg-surface px-4 py-3", canCarts ? "hover:bg-surface-2" : "pointer-events-none")}
          title="Sacolas sem pedido, paradas há mais de 30 minutos, com atividade nas últimas 24 h.">
          <span className="min-w-0">
            <span className="eyebrow block truncate">Carrinhos abandonados · 24 h</span>
            <span className="num mt-1.5 block text-[24px] font-medium leading-none tracking-tight">{carts ? num(carts.count) : "—"}</span>
          </span>
          <span className="flex shrink-0 flex-col items-end gap-1">
            <span className="num text-[12px] text-fg-2">{carts ? brl(carts.cents) : ""}</span>
            {canCarts && <span className="eyebrow">recuperar →</span>}
          </span>
        </Link>
        <Link href="/loja/configuracoes" className="flex min-w-0 items-center justify-between gap-3 rounded-md border border-line bg-surface px-4 py-3 hover:bg-surface-2"
          title="A loja confere o status com até 15 s de atraso.">
          <span className="min-w-0">
            <span className="eyebrow block truncate">Loja</span>
            <span className="mt-1.5 block text-[24px] font-medium leading-none tracking-tight">{settings ? (closed ? "Fechada" : "Aberta") : "—"}</span>
          </span>
          <span className="flex shrink-0 flex-col items-end gap-1">
            {settings && <Chip tone={closed ? "warning" : "signal"}>{closed ? "com senha" : "para todos"}</Chip>}
            <span className="eyebrow">configurar →</span>
          </span>
        </Link>
      </div>

      <Panel className="mt-4" eyebrow="Pedidos" title="Linha de processo" right={<Link href="/loja/pedidos" className="eyebrow hover:text-fg">abrir pedidos →</Link>}>
        <ProcessLine compact stats={line} href={(e, late) => `/loja/pedidos${e ? `?e=${e}${late ? "&atraso=1" : ""}` : ""}`} />
      </Panel>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Panel eyebrow="Vendas" title={grain === "hour" ? "Receita por hora" : "Receita por dia"} className="xl:col-span-2"
          right={<span className="mono flex items-center gap-3 text-[10.5px] text-fg-3"><span className="flex items-center gap-1"><span className="h-2 w-2 bg-[var(--chart-1)]" />receita</span><span className="flex items-center gap-1"><span className="h-2 w-2 bg-[var(--chart-3)]" />pedidos</span></span>}>
          {k.paid ? <SalesChart data={sales} grain={grain} /> : <Empty title="Nenhuma venda paga no período." />}
        </Panel>

        <div className="grid gap-4">
          <Panel eyebrow="Evento" title="Retirada" right={<Link href="/loja/retirada" className="eyebrow hover:text-fg">abrir balcão →</Link>}>
            <div className="flex items-end justify-between gap-3">
              <p className="num text-[28px] font-medium leading-none tracking-tight">{num(k.pickedUp)}<span className="text-fg-3"> / {num(k.soldAll)}</span></p>
              <p className="mono text-[11px] text-fg-3">{pct(pickupPct, 0)} retirados</p>
            </div>
            <div className="mt-3 h-2 w-full rounded-xs bg-surface-3"><div className="h-full rounded-xs bg-signal" style={{ width: `${Math.round(pickupPct ?? 0)}%` }} /></div>
            <p className="mt-2 text-fg-3">{num(k.toPickup)} {k.toPickup === 1 ? "pedido pago espera" : "pedidos pagos esperam"} a retirada.</p>
          </Panel>
          <Panel eyebrow="Pagamento" title="Pix × cartão">
            <ul className="grid gap-3">
              {mix.map((m) => (
                <li key={m.method}>
                  <div className="flex items-baseline justify-between gap-2"><span>{METHOD[m.method]}</span><span className="num text-fg-2">{num(m.orders)} · {brl(m.cents)}</span></div>
                  <div className="mt-1.5 h-1.5 w-full rounded-xs bg-surface-3"><div className={cx("h-full rounded-xs", m.method === "pix" ? "bg-active" : "bg-[var(--chart-2)]")} style={{ width: `${Math.round((m.cents / mixMax) * 100)}%` }} /></div>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-fg-3">Cancelados no período: {num(k.canceled)} · Reembolsos: {brl(k.refundedCents)}</p>
          </Panel>
        </div>
      </div>

      <Panel className="mt-4" eyebrow="Local" title="Mapa de compras"
        right={<span className="mono hidden text-[10.5px] text-fg-3 sm:inline">pedidos pagos no filtro</span>}>
        <SalesMap data={geoData} uf={f.uf} cidade={f.cidade} />
      </Panel>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        {grid.map((g) => (
          <Panel key={g.product.id} eyebrow="Grade por tamanho · estoque atual" title={g.product.name} pad={false}
            right={<span className="num text-[12px] text-fg-2">{num(g.sold)} de {num(g.total)} vendidas · {brl(g.revenue)}</span>}>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={th}>Tamanho</th>
                  <th className={`${th} text-right`}>Vendidas</th>
                  <th className={`${th} text-right max-sm:hidden`}>Retiradas</th>
                  <th className={`${th} text-right max-sm:hidden`}>Reservadas</th>
                  <th className={`${th} text-right`}>Disponíveis</th>
                  <th className={`${th} w-[30%] max-md:hidden`}>Ocupação</th>
                </tr>
              </thead>
              <tbody>
                {g.rows.map((r) => (
                  <tr key={r.variantId} className="hover:bg-surface-2">
                    <td className={`${td} mono font-medium`}>{r.size}</td>
                    <td className={`${td} num text-right`}>{num(r.sold)}</td>
                    <td className={`${td} num text-right text-fg-3 max-sm:hidden`}>{num(r.pickedUp)}</td>
                    <td className={`${td} num text-right text-fg-3 max-sm:hidden`}>{num(r.reserved)}</td>
                    <td className={cx(td, "num text-right", r.available === 0 ? "text-danger" : r.available <= 3 ? "text-warning" : "")}>{r.available === 0 ? "esgotado" : num(r.available)}</td>
                    <td className={`${td} max-md:hidden`}>
                      <div className="flex h-1.5 w-full overflow-hidden rounded-xs bg-surface-3" title={`${r.sold} vendidas · ${r.reserved} reservadas · ${r.available} disponíveis`}>
                        <div className="h-full bg-active" style={{ width: `${r.total ? (r.sold / r.total) * 100 : 0}%` }} />
                        <div className="h-full bg-[var(--chart-2)]" style={{ width: `${r.total ? (r.reserved / r.total) * 100 : 0}%` }} />
                      </div>
                    </td>
                  </tr>
                ))}
                <tr className="bg-surface-2/60">
                  <td className={`${td} eyebrow`}>Total</td>
                  <td className={`${td} num text-right font-medium`}>{num(g.sold)}</td>
                  <td className={`${td} num text-right text-fg-3 max-sm:hidden`}>{num(g.pickedUp)}</td>
                  <td className={`${td} num text-right text-fg-3 max-sm:hidden`}>{num(g.reserved)}</td>
                  <td className={`${td} num text-right`}>{num(g.available)}</td>
                  <td className={`${td} max-md:hidden mono text-[11px] text-fg-3`}>{pct(g.total ? (g.sold / g.total) * 100 : null, 0)} vendido</td>
                </tr>
              </tbody>
            </table>
          </Panel>
        ))}
      </div>

      <Panel className="mt-4" eyebrow="Pedidos" title="Últimos pedidos" pad={false} right={<Link href="/loja/pedidos" className="eyebrow hover:text-fg">ver todos →</Link>}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px]">
            <thead><tr><th className={th}>ID</th><th className={th}>Comprador</th><th className={th}>Peças</th><th className={`${th} text-right`}>Total</th><th className={th}>Status</th><th className={`${th} text-right`}>Quando</th></tr></thead>
            <tbody>
              {recent.map((o) => (
                <tr key={o.id} className="hover:bg-surface-2">
                  <td className={td}><Link href={`/loja/pedidos?id=${o.id}`} className="mono font-medium hover:underline">{o.code}</Link></td>
                  <td className={`${td} max-w-[220px] truncate`}>{o.name}</td>
                  <td className={td}><span className="flex gap-1">{o.items.map((i) => <Chip key={i.variantId} tone="outline">{i.quantity > 1 ? `${i.quantity}× ` : ""}{i.name.replace(/^(Camiseta|Regata) /, "")} {i.size}</Chip>)}</span></td>
                  <td className={`${td} num text-right`}>{brl(o.totalCents)}</td>
                  <td className={td}><Chip tone={STATUS[o.status].tone}>{STATUS[o.status].short}</Chip></td>
                  <td className={`${td} mono text-right text-[11px] text-fg-3`}>{ago(o.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!recent.length && <Empty title="Nenhum pedido ainda." />}
      </Panel>
    </div>
  );
}
