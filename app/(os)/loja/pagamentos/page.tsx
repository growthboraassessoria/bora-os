import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { dateTime, num, pct } from "@/lib/format";
import { PageHead, Panel, Stat, Chip, Empty, th, td, cx } from "@/components/ui";
import { snapshot } from "@/lib/loja/store";
import { brl, METHOD, PROVIDER, type LOrder } from "@/lib/loja/types";
import { LojaError, ModeChip } from "../parts";

export const metadata = { title: "Loja · Pagamentos" };

type Sit = "aprovado" | "aguardando" | "vencido" | "cancelado" | "estorno" | "reembolsado";
const SIT: Record<Sit, { label: string; tone: "signal" | "warning" | "neutral" | "danger" | "outline" }> = {
  aprovado: { label: "Aprovado", tone: "signal" },
  aguardando: { label: "Aguardando", tone: "warning" },
  vencido: { label: "Vencido", tone: "neutral" },
  cancelado: { label: "Cancelado", tone: "neutral" },
  estorno: { label: "Estorno pendente", tone: "danger" },
  reembolsado: { label: "Reembolsado", tone: "outline" },
};
function situation(o: LOrder): Sit {
  if (o.status === "refunded") return "reembolsado";
  if (o.status === "pending") return "aguardando";
  if (o.status === "canceled") return o.paidAt ? "estorno" : o.events.some((e) => e.kind === "expired") ? "vencido" : "cancelado";
  return "aprovado";
}
const minutesLeft = (iso: string | null) => (iso ? Math.max(0, Math.round((new Date(iso).getTime() - Date.now()) / 60000)) : null);

const TABS: { id: string; label: string }[] = [
  { id: "", label: "Todos" }, { id: "aprovado", label: "Aprovados" }, { id: "aguardando", label: "Aguardando" },
  { id: "estorno", label: "Estorno pendente" }, { id: "vencido", label: "Vencidos" }, { id: "reembolsado", label: "Reembolsados" },
];

export default async function Pagamentos({ searchParams }: { searchParams: Promise<{ s?: string; m?: string }> }) {
  await requirePerm("loja.orders.read");
  const sp = await searchParams;
  let snap;
  try {
    snap = await snapshot();
  } catch (e) {
    return <LojaError error={e} />;
  }
  const all = snap.orders.map((o) => ({ o, sit: situation(o) }));
  const ok = all.filter((x) => x.sit === "aprovado");
  const sum = (l: typeof all) => l.reduce((n, x) => n + x.o.totalCents, 0);
  const byM = (m: string) => ok.filter((x) => x.o.paymentMethod === m);
  const decided = all.filter((x) => x.sit !== "aguardando");
  const approval = decided.length ? (all.filter((x) => x.o.paidAt).length / decided.length) * 100 : null;
  const list = all.filter((x) => (!sp.s || x.sit === sp.s) && (!sp.m || x.o.paymentMethod === sp.m));
  const link = (patch: Record<string, string | undefined>) => {
    const n = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, ...patch })) if (v) n.set(k, v);
    return `?${n}`;
  };
  const count = (s: string) => (s ? all.filter((x) => x.sit === s).length : all.length);

  return (
    <div className="p-4 md:p-6">
      <PageHead eyebrow="Loja · Pagamentos" title="Pagamentos" desc="Pix e cartão pela Pagar.me. A reserva das peças vale 60 minutos; sem pagamento, o pedido vence e a grade volta." right={<ModeChip mode={snap.mode} />} />

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-3 xl:grid-cols-6">
        <Stat label="Recebido" value={brl(sum(ok))} signal hint="Pagamentos aprovados de pedidos pagos ou retirados." />
        <Stat label="Pix" value={brl(sum(byM("pix")))} hint={`${byM("pix").length} pagamentos`} />
        <Stat label="Cartão" value={brl(sum(byM("card")))} hint={`${byM("card").length} pagamentos`} />
        <Stat label={`Aguardando · ${num(count("aguardando"))}`} value={brl(sum(all.filter((x) => x.sit === "aguardando")))} hint="Pedidos com a reserva ativa, esperando o pagamento." />
        <Stat label="Taxa de aprovação" value={pct(approval, 0)} hint="Pedidos pagos ÷ pedidos já decididos (pagos, vencidos ou cancelados)." />
        <Stat label="Reembolsado" value={brl(sum(all.filter((x) => x.sit === "reembolsado")))} hint="Estornos registrados no OS." />
      </div>

      {count("estorno") > 0 && (
        <Link href={link({ s: "estorno" })} className="mt-3 flex items-center gap-2 rounded-sm border border-danger/40 bg-danger-soft px-3 py-2 text-[12.5px] text-danger">
          <span className="mono text-[10px] uppercase tracking-[0.08em]">Atenção</span>
          <span className="text-fg">{count("estorno")} {count("estorno") === 1 ? "pedido pago foi cancelado" : "pedidos pagos foram cancelados"} e ainda {count("estorno") === 1 ? "precisa" : "precisam"} do estorno na Pagar.me.</span>
        </Link>
      )}

      <Panel className="mt-4" pad={false}
        title={
          <span className="no-scrollbar -mx-1 flex gap-1 overflow-x-auto">
            {TABS.map((t) => (
              <Link key={t.id} href={link({ s: t.id || undefined })} className={cx("mono flex h-7 shrink-0 items-center gap-1.5 rounded-sm px-2 text-[11px] font-normal uppercase tracking-[0.06em]", (sp.s ?? "") === t.id ? "bg-surface-3 text-fg" : "text-fg-3 hover:text-fg")}>
                {t.label}<span className="num text-fg-3">{count(t.id)}</span>
              </Link>
            ))}
          </span>
        }
        right={
          <span className="flex gap-1">
            {[["", "Todos"], ["pix", "Pix"], ["card", "Cartão"]].map(([id, l]) => (
              <Link key={id} href={link({ m: id || undefined })} className={cx("mono rounded-sm px-2 py-1 text-[11px] uppercase tracking-[0.06em]", (sp.m ?? "") === id ? "bg-surface-3 text-fg" : "text-fg-3 hover:text-fg")}>{l}</Link>
            ))}
          </span>
        }>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px]">
            <thead>
              <tr><th className={th}>ID</th><th className={th}>Comprador</th><th className={th}>Forma</th><th className={th}>Provedor</th><th className={th}>ID do pagamento</th><th className={`${th} text-right`}>Valor</th><th className={th}>Situação</th><th className={th}>Criado</th><th className={th}>Pago</th></tr>
            </thead>
            <tbody>
              {list.map(({ o, sit }) => (
                <tr key={o.id} className="hover:bg-surface-2">
                  <td className={td}><Link href={`/loja/pedidos?id=${o.id}`} className="mono font-medium hover:underline">{o.code}</Link></td>
                  <td className={`${td} max-w-[200px] truncate`}>{o.name}</td>
                  <td className={td}>{METHOD[o.paymentMethod]}</td>
                  <td className={`${td} text-fg-3`}>{PROVIDER(o.paymentProvider)}</td>
                  <td className={`${td} mono text-[11px] text-fg-3`}>{o.paymentId ?? "—"}</td>
                  <td className={`${td} num text-right`}>{brl(o.totalCents)}</td>
                  <td className={td}>
                    <Chip tone={SIT[sit].tone}>{SIT[sit].label}</Chip>
                    {sit === "aguardando" && <span className="mono ml-1.5 text-[10.5px] text-fg-3">vence em {minutesLeft(o.expiresAt)} min</span>}
                  </td>
                  <td className={`${td} mono text-[11px] text-fg-3`}>{dateTime(o.createdAt)}</td>
                  <td className={`${td} mono text-[11px] text-fg-3`}>{dateTime(o.paidAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!list.length && <Empty title="Nenhum pagamento nesse filtro." />}
      </Panel>
    </div>
  );
}
