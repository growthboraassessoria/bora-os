import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { periodRange, num, pct, dateTime } from "@/lib/format";
import { PageHead, Panel, Stat, Chip, Bar, th, td } from "@/components/ui";
import { PeriodPicker } from "@/components/builder/Filters";
import { snapshot } from "@/lib/triathlon/store";
import { kpis, funnel, segments, byChannel, daily } from "@/lib/triathlon/metrics";
import { CHANNEL_LABEL, PROFILE_LABEL } from "@/lib/triathlon/types";
import { ModeChip, TriError } from "./parts";
import { BuyForm, GroupForm, SalesWhatsappForm } from "./forms";
import { salesWhatsapp } from "@/lib/triathlon/sales";

export const metadata = { title: "Triathlon · Painel" };
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

export default async function TriPainel({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const auth = await requirePerm("tri.dashboard.read");
  const sp = await searchParams;
  const wpp = await salesWhatsapp().catch(() => ({ url: "", groupUrl: "", groupMode: "off" as const, buy: { url: "", plan: "", total: 0, installments: 1, popup: true }, version: 0, updatedAt: null, updatedBy: null }));
  const linksMeta = wpp.version ? `Versão ${wpp.version}${wpp.updatedBy ? ` · ${wpp.updatedBy}` : ""}${wpp.updatedAt ? ` · ${dateTime(wpp.updatedAt)}` : ""}` : "Nenhum link salvo ainda.";
  const period = periodRange(sp.p);
  let snap;
  try {
    snap = await snapshot();
  } catch (e) {
    return <TriError error={e} />;
  }
  const from = new Date(period.from);
  const to = new Date(period.to);
  const k = kpis(snap, from, to);
  const f = funnel(snap.athletes);
  const seg = segments(snap.athletes);
  const ch = byChannel(snap.athletes);
  const days = daily(snap, from, to);
  const fMax = Math.max(1, f[0]?.count ?? 0);
  const dMax = Math.max(1, ...days.map((d) => d.leads));
  const done = Math.max(1, seg.profiles.reduce((t, p) => t + p.count, 0));

  return (
    <div className="p-4 md:p-6">
      <PageHead
        eyebrow="Triathlon · 70.3 Brasília 2027"
        title="Painel"
        desc={`Captação do BORA Triathlon: visitas, diagnóstico Meu Plano 113, avaliações e contratos. Números dos últimos ${period.label.toLowerCase()}, comparados ao período anterior.`}
        right={<><ModeChip mode={snap.mode} /><PeriodPicker value={period.id} /></>}
      />

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4 xl:grid-cols-7">
        <Stat label="Visitas" value={num(k.visits)} cur={k.visits} prev={k.visitsPrev} hint="Sessões únicas na página da campanha." />
        <Stat label="Leads" value={num(k.leads)} cur={k.leads} prev={k.leadsPrev} hint="Pessoas que se identificaram no diagnóstico." />
        <Stat label="Diagnósticos" value={num(k.completed)} cur={k.completed} prev={k.completedPrev} signal hint="Meu Plano 113 concluído." />
        <Stat label="Conclusão" value={pct(k.completionRate)} hint="Concluídos ÷ iniciados no período." />
        <Stat label="Avaliações" value={num(k.contacts)} cur={k.contacts} prev={k.contactsPrev} hint="Pedidos de contato com a equipe técnica." />
        <Stat label="Alunos" value={num(k.students)} hint="Pagamento confirmado ou aluno ativo (total)." />
        <Stat label="Receita" value={brl(k.revenue)} hint="Soma dos pagamentos confirmados pelo webhook (total)." />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <SalesWhatsappForm value={wpp.url} canEdit={auth.perms.has("tri.area.manage")} meta={linksMeta} />
        <GroupForm url={wpp.groupUrl} mode={wpp.groupMode} canEdit={auth.perms.has("tri.area.manage")} meta={linksMeta} />
        <div className="lg:col-span-2">
          <BuyForm value={wpp.buy} canEdit={auth.perms.has("tri.area.manage")} meta={linksMeta} />
        </div>
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-12">
        <Panel eyebrow="Funil" title="Da identificação ao aluno ativo" className="xl:col-span-7">
          <ul className="grid gap-2">
            {f.map((s, i) => (
              <li key={s.id} className="grid grid-cols-[150px_1fr_70px] items-center gap-3 text-[12.5px]">
                <span className="text-fg-2">{s.label}</span>
                <Bar value={s.count} max={fMax} />
                <span className="mono text-right">
                  {num(s.count)}
                  {i > 0 && f[i - 1].count ? <span className="ml-1 text-fg-3">{Math.round((s.count / f[i - 1].count) * 100)}%</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel eyebrow="Segmentos" title="Quem está chegando" className="xl:col-span-5">
          <div className="grid grid-cols-2 gap-2">
            <Stat label="Inscritos sem assessoria" value={num(seg.registeredWithoutCoach)} signal hint="Público prioritário: inscrito na prova e sem treinador." />
            <Stat label="Pelo Gabriel" value={num(seg.viaCoach)} hint="Link, UTM ou cupom do Gabriel." />
            <Stat label="Iniciantes" value={num(seg.beginners)} />
            <Stat label="Experientes" value={num(seg.experienced)} />
            <Stat label="Sem bicicleta" value={num(seg.needsBike)} />
            <Stat label="Com cupom" value={num(seg.withCoupon)} />
          </div>
          <ul className="mt-4 grid gap-2">
            {seg.profiles.map((p) => (
              <li key={p.id} className="grid grid-cols-[170px_1fr_40px] items-center gap-3 text-[12.5px]">
                <span className="text-fg-2">{p.id} · {PROFILE_LABEL[p.id]}</span>
                <Bar value={p.count} max={done} />
                <span className="mono text-right">{num(p.count)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-12">
        <Panel eyebrow="Origem" title="Por canal" className="xl:col-span-7" pad={false}>
          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead>
                <tr>
                  <th className={th}>Canal</th>
                  <th className={`${th} text-right`}>Leads</th>
                  <th className={`${th} text-right`}>Diagnósticos</th>
                  <th className={`${th} text-right`}>Avaliações</th>
                  <th className={`${th} text-right`}>Alunos</th>
                </tr>
              </thead>
              <tbody>
                {ch.length === 0 && (
                  <tr><td className={td} colSpan={5}>Sem leads ainda.</td></tr>
                )}
                {ch.map((c) => (
                  <tr key={c.channel}>
                    <td className={td}>{CHANNEL_LABEL[c.channel] ?? c.channel}</td>
                    <td className={`${td} mono text-right`}>{num(c.leads)}</td>
                    <td className={`${td} mono text-right`}>{num(c.completed)}</td>
                    <td className={`${td} mono text-right`}>{num(c.contacts)}</td>
                    <td className={`${td} mono text-right`}>{num(c.students)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel eyebrow="Por dia" title="Leads e diagnósticos" className="xl:col-span-5" right={<Link href="/triathlon/atletas" className="text-[12px] text-fg-3 hover:text-fg">ver atletas →</Link>}>
          <ul className="grid max-h-[320px] gap-1.5 overflow-y-auto pr-1">
            {[...days].reverse().map((d) => (
              <li key={d.day} className="grid grid-cols-[72px_1fr_88px] items-center gap-3 text-[12px]">
                <span className="mono text-fg-3">{d.day.slice(8, 10)}/{d.day.slice(5, 7)}</span>
                <Bar value={d.leads} max={dMax} />
                <span className="mono text-right text-fg-2">{d.leads} · <span className="text-fg">{d.completed}</span></span>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex items-center gap-2 text-[11.5px] text-fg-3"><Chip tone="outline">leads · diagnósticos</Chip> CAC por canal entra quando o investimento de mídia for registrado.</p>
        </Panel>
      </div>
    </div>
  );
}
