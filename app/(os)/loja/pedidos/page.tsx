import Link from "next/link";
import { cookies } from "next/headers";
import { ChevronRight, X } from "lucide-react";
import { requirePerm } from "@/lib/auth";
import { num, dateTime } from "@/lib/format";
import { Chip, Empty, inspectorWrap, th, td, cx } from "@/components/ui";
import { snapshot, lojaUrl } from "@/lib/loja/store";
import { brl, matchesStatus, METHOD, safe, searchOrders, STATUS_FILTERS } from "@/lib/loja/types";
import { flowOf, lineStats, matchesStage, STATION_ORDER, stTone, type Flow, type StationId } from "@/lib/loja/etapas";
import { ProcessLine } from "@/components/loja/ProcessLine";
import { PaymentChip, StageMeter } from "@/components/loja/Stage";
import { BulkAll, BulkBar, BulkCheck, BulkProvider } from "@/components/loja/BulkStage";
import { Items, LojaError, ModeChip } from "../parts";
import { OrderFilters } from "./OrderFilters";
import { inRange, orderDateRange } from "@/lib/loja/filters";
import { OrderInspector } from "./OrderInspector";

export const metadata = { title: "Loja · Pedidos" };
const PAGE = 50;
type SP = Record<string, string | undefined>;

/** Estações de onde a ação em massa consegue avançar (pago → processamento → separado → pronto). */
const BULKABLE: (StationId | null)[] = ["pagamento", "processamento", "separacao"];

/** 20/11 22:10 */
// Dia e hora da compra no fuso de Brasília: "qua, 27/11" e "16:08".
const buyDay = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" }).replace(".", "");
const buyTime = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

function href(sp: SP, patch: SP) {
  const n = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...sp, ...patch })) if (v) n.set(k, v);
  return `?${n}`;
}

export default async function Pedidos({ searchParams }: { searchParams: Promise<SP> }) {
  const a = await requirePerm("loja.orders.read");
  const sp = await searchParams;
  // Linha de processo recolhida ou aberta (escolha da pessoa, guardada pelo ProcessBoard).
  const lineCollapsed = (await cookies()).get("bos_loja_linha")?.value === "collapsed";
  let snap;
  try {
    snap = await snapshot();
  } catch (e) {
    return <LojaError error={e} />;
  }
  const now = Date.now();
  const page = Math.max(1, Number(sp.page) || 1);
  const period = orderDateRange(sp);
  const base = searchOrders(snap.orders, sp.q).filter((o) => inRange(o.createdAt, period) && (!sp.m || o.paymentMethod === sp.m) && (!sp.pr || o.items.some((i) => i.productId === sp.pr)));
  const flows = new Map<string, Flow>(base.map((o) => [o.id, flowOf(o, now)]));
  const flow = (id: string) => flows.get(id)!;
  const line = lineStats(base, base.map((o) => flow(o.id)), now);
  const counts: Record<string, number> = { all: base.length };
  for (const f of STATUS_FILTERS) if (f.id) counts[f.id] = base.filter((o) => matchesStatus(o, f.id)).length;
  let list = base.filter((o) => matchesStatus(o, sp.s) && matchesStage(flow(o.id), sp.e, sp.atraso === "1"));
  // Filtrando por estação: o mais antigo parado primeiro (fila da estação).
  if (sp.e && STATION_ORDER.includes(sp.e as StationId) && sp.e !== "retirado") list = [...list].sort((x, y) => flow(x.id).enteredAt.localeCompare(flow(y.id).enteredAt));
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const rows = list.slice((page - 1) * PAGE, page * PAGE).map(safe);
  const selected = sp.id ? snap.orders.find((o) => o.id === sp.id) : undefined;
  const products = snap.products.filter((p) => snap.orders.some((o) => o.items.some((i) => i.productId === p.id)) || p.status === "active").map((p) => ({ id: p.id, name: p.name }));
  const revenue = list.filter((o) => o.status === "paid" || o.status === "delivered").reduce((n, o) => n + o.totalCents, 0);
  const manage = a.perms.has("loja.orders.manage");
  const bulkable = (id: string) => manage && BULKABLE.includes(flow(id).station);
  const pageBulk = rows.filter((o) => bulkable(o.id)).map((o) => o.id);
  const stationName = sp.e ? [...line.stations, ...line.exceptions].find((x) => x.id === sp.e)?.label : null;

  return (
    <BulkProvider>
    {/* No celular a página rola inteira (linha + lista); a partir do md, só a tabela rola. */}
    <div className="flex min-h-0 md:h-full">
      {/* @container/pedidos: com pouco espaço (ficha e menu abertos numa janela menor), a tabela vira a lista compacta. */}
      <div className="@container/pedidos flex min-w-0 flex-1 flex-col">
        <div className="border-b border-line p-4 md:px-6">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
            <div className="shrink-0">
              <p className="eyebrow max-md:hidden">Loja · Pedidos</p>
              <h1 className="mt-1 text-[20px] font-semibold tracking-tight">{num(list.length)} {list.length === 1 ? "pedido" : "pedidos"}{stationName && <span className="text-fg-3"> · {stationName}{sp.atraso === "1" ? " · atrasados" : ""}</span>}</h1>
              <p className="num mt-0.5 whitespace-nowrap text-[12px] text-fg-3">{brl(revenue)} em pedidos pagos nesta lista</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <ModeChip mode={snap.mode} />
              <Chip tone="outline" className="max-md:hidden">CPF e contato mascarados{a.perms.has("loja.orders.pii") ? " · revele na ficha" : ""}</Chip>
            </div>
          </div>
          <div className="mb-3">
            <ProcessLine
              stats={line}
              active={sp.e}
              lateOnly={sp.atraso === "1"}
              href={(e, late) => href(sp, { e: e ?? undefined, atraso: late ? "1" : undefined, s: undefined, page: undefined, id: undefined })}
              orders={base.map((o) => ({ id: o.id, code: o.code, name: o.name, totalCents: o.totalCents }))}
              flows={base.map((o) => flow(o.id))}
              orderHref={(id) => href(sp, { id })}
              manage={manage}
              collapsed={lineCollapsed}
            />
          </div>
          <OrderFilters sp={sp} counts={counts} products={products} canExport={a.perms.has("loja.export")} periodLabel={period?.label ?? null} />
          {stationName && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5" aria-label="Filtro da linha de processo">
              <span className="eyebrow">Filtro</span>
              <Link href={href(sp, { e: undefined, atraso: undefined, page: undefined })} scroll={false} title="Tirar o filtro da etapa"
                className={cx(stTone(sp.e), "inline-flex h-6 items-center gap-1.5 rounded-xs border border-(--st)/50 bg-(--st)/12 px-2 text-[11.5px] text-(--st) hover:bg-(--st)/20")}>
                <span className="h-1.5 w-1.5 rounded-full bg-(--st)" aria-hidden />
                Etapa: {stationName}
                <X size={12} aria-hidden /><span className="sr-only">remover filtro</span>
              </Link>
              {sp.atraso === "1" && (
                <Link href={href(sp, { atraso: undefined, page: undefined })} scroll={false} title="Mostrar todos da etapa, não só os atrasados"
                  className="inline-flex h-6 items-center gap-1.5 rounded-xs border border-warning/50 bg-warning-soft px-2 text-[11.5px] text-warning hover:brightness-110">
                  <span className="late-dot h-1.5 w-1.5 shrink-0 rounded-full" aria-hidden />
                  Só atrasados
                  <X size={12} aria-hidden /><span className="sr-only">remover filtro</span>
                </Link>
              )}
            </div>
          )}
        </div>

        {/* Celular e coluna estreita: lista compacta (no computador, rola sozinha como a tabela) */}
        <ul className="divide-y divide-line md:min-h-0 md:flex-1 md:overflow-y-auto @min-[860px]/pedidos:hidden">
          {rows.map((o) => (
            <li key={o.id} className={cx("flex items-center", sp.id === o.id && "bg-surface-2")}>
              {manage && <span className="grid w-10 shrink-0 place-items-center self-stretch pl-2">{bulkable(o.id) && <BulkCheck id={o.id} label={o.code} />}</span>}
              <Link href={href(sp, { id: o.id })} scroll={false} className={cx("press flex min-w-0 flex-1 items-center gap-3 py-3 pr-4", !manage && "pl-4")}>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-[15px] font-medium">{o.name}</span>
                    <span className="num shrink-0 text-[13px]">{brl(o.totalCents)}</span>
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] text-fg-3">
                    <span className="mono text-fg-2">{o.code}</span>
                    <span className="text-fg-2">{buyDay(o.createdAt)} · <span className="mono">{buyTime(o.createdAt)}</span></span>
                    <PaymentChip flow={flow(o.id)} />
                    <Items items={o.items} />
                  </span>
                  <StageMeter flow={flow(o.id)} className="mt-1.5 max-w-full" />
                </span>
                <ChevronRight size={16} className="shrink-0 text-fg-3" />
              </Link>
            </li>
          ))}
        </ul>

        {/* Computador. As colunas se ajustam à largura da própria lista (não da janela): com a ficha aberta ou o menu
            aberto, saem primeiro Nº, depois CPF (a data da compra fica sempre); a forma de pagamento vira só a etiqueta. */}
        <div className="@container/lista hidden min-h-0 flex-1 overflow-auto @min-[860px]/pedidos:block">
          <table className="w-full">
            <thead className="sticky top-0 z-10 bg-bg">
              <tr>
                {manage && <th className={`${th} w-8 !pr-0`}><BulkAll ids={pageBulk} /></th>}
                <th className={th}>ID</th>
                <th className={cx(th, "@max-[1200px]/lista:hidden")}>Nº</th>
                <th className={th}>Data da compra</th>
                <th className={th}>Comprador</th>
                <th className={cx(th, "@max-[1100px]/lista:hidden")}>CPF</th>
                <th className={th}>Peças</th>
                <th className={`${th} text-right`}>Total</th>
                <th className={th}>Pagamento</th>
                <th className={th}>Etapa</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o.id} className={cx("hover:bg-surface-2", sp.id === o.id && "bg-surface-2")}>
                  {manage && <td className={`${td} w-8 !pr-0`}>{bulkable(o.id) && <BulkCheck id={o.id} label={o.code} />}</td>}
                  <td className={td}><Link href={href(sp, { id: o.id })} scroll={false} className="mono font-medium hover:underline">{o.code}</Link>{o.needsAttention && <span className="ml-1.5 text-danger" title="Precisa de atenção">●</span>}</td>
                  <td className={`${td} mono text-fg-3 @max-[1200px]/lista:hidden`}>#{o.number}</td>
                  <td className={`${td} whitespace-nowrap`} title={`Pedido criado em ${dateTime(o.createdAt)}${o.paidAt ? ` · pago em ${dateTime(o.paidAt)}` : ""}`}><span className="text-fg">{buyDay(o.createdAt)}</span> <span className="mono text-fg-2">· {buyTime(o.createdAt)}</span></td>
                  <td className={`${td} max-w-[200px] truncate @max-[1100px]/lista:max-w-[160px]`} title={o.name}><Link href={href(sp, { id: o.id })} scroll={false}>{o.name}</Link></td>
                  <td className={`${td} mono text-fg-3 @max-[1100px]/lista:hidden`}>{o.cpf}</td>
                  <td className={`${td} max-w-[240px]`}><Items items={o.items} /></td>
                  <td className={`${td} num text-right`}>{brl(o.totalCents)}</td>
                  <td className={td}>
                    <span className="flex items-center gap-1.5">
                      <PaymentChip flow={flow(o.id)} />
                      <span className="text-[11.5px] text-fg-3 @max-5xl/lista:hidden">{METHOD[o.paymentMethod]}</span>
                      {o.couponCode && <span className="mono text-[10.5px] text-fg-3 @max-6xl/lista:hidden">{o.couponCode}</span>}
                    </span>
                  </td>
                  <td className={`${td} max-w-[240px]`} title={o.status === "delivered" && o.pickedUpAt ? `Retirado em ${dateTime(o.pickedUpAt)} · entregue por ${o.pickedUpBy ?? "—"}` : undefined}>
                    <StageMeter flow={flow(o.id)} short chip className="max-w-full" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && <Empty title={sp.q ? "Nenhum pedido encontrado com essa busca." : "Nenhum pedido com esses filtros."}>Busque pelo ID (BR-…), número, nome, CPF com 11 dígitos, telefone ou e-mail.</Empty>}
        </div>
        {!rows.length && <div className="@min-[860px]/pedidos:hidden"><Empty title="Nenhum pedido encontrado." /></div>}

        {manage && <BulkBar />}
        <div className="flex h-12 shrink-0 items-center justify-between border-t border-line px-4 md:h-11 md:px-6">
          <p className="mono text-[11px] text-fg-3">página {page} de {pages}</p>
          <div className="flex gap-1">
            <Link aria-disabled={page <= 1} href={href(sp, { page: String(page - 1) })} scroll={false} className={cx("rounded-sm border border-line-strong px-2.5 py-1 text-[12px]", page <= 1 && "pointer-events-none opacity-40")}>Anterior</Link>
            <Link aria-disabled={page >= pages} href={href(sp, { page: String(page + 1) })} scroll={false} className={cx("rounded-sm border border-line-strong px-2.5 py-1 text-[12px]", page >= pages && "pointer-events-none opacity-40")}>Próxima</Link>
          </div>
        </div>
      </div>

      {selected && (
        <div className={inspectorWrap}>
          <OrderInspector
            key={selected.id + selected.events.length + selected.status}
            order={safe(selected)}
            flow={flows.get(selected.id) ?? flowOf(selected, now)}
            closeHref={href(sp, { id: undefined })}
            imageBase={lojaUrl()}
            perms={{
              pii: a.perms.has("loja.orders.pii"),
              manage,
              pickup: a.perms.has("loja.pickup"),
            }}
          />
        </div>
      )}
    </div>
    </BulkProvider>
  );
}
