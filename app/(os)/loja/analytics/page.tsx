import { requirePerm } from "@/lib/auth";
import { dateTime, dec, num, pct, periodRange } from "@/lib/format";
import { PageHead, Panel, Stat, Chip, Empty, th, td, cx } from "@/components/ui";
import { PeriodPicker } from "@/components/builder/Filters";
import { TrafficChart } from "@/components/loja/Charts";
import { lojaMode } from "@/lib/loja/store";
import { analytics, type Row, type Vital } from "@/lib/loja/analytics";
import { brl } from "@/lib/loja/types";
import { LojaError, ModeChip } from "../parts";

export const metadata = { title: "Loja · Analytics" };

const dur = (sec: number | null) => {
  if (sec == null) return "—";
  const s = Math.round(sec);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}min ${String(s % 60).padStart(2, "0")}s`;
};

const VITAL: Record<string, { label: string; unit: "ms" | "" ; hint: string }> = {
  lcp: { label: "LCP", unit: "ms", hint: "Maior elemento visível carregado. Bom: até 2,5 s." },
  cls: { label: "CLS", unit: "", hint: "Quanto a página pula enquanto carrega. Bom: até 0,1." },
  inp: { label: "INP", unit: "ms", hint: "Tempo de resposta a toques e cliques. Bom: até 200 ms." },
  fcp: { label: "FCP", unit: "ms", hint: "Primeiro conteúdo na tela. Bom: até 1,8 s." },
  ttfb: { label: "TTFB", unit: "ms", hint: "Resposta do servidor. Bom: até 0,8 s." },
};
const RATING: Record<NonNullable<Vital["rating"]>, { label: string; tone: "signal" | "warning" | "danger" }> = {
  good: { label: "bom", tone: "signal" }, ni: { label: "melhorar", tone: "warning" }, poor: { label: "ruim", tone: "danger" },
};
const vitalValue = (v: Vital) => (v.p75 == null ? "—" : v.name === "cls" ? dec(v.p75, 3) : v.p75 >= 1000 ? `${dec(v.p75 / 1000, 2)} s` : `${Math.round(v.p75)} ms`);

function BarList({ rows, total, empty, extra }: { rows: Row[]; total: number; empty: string; extra?: boolean }) {
  if (!rows.length) return <p className="px-4 py-6 text-center text-fg-3">{empty}</p>;
  const max = Math.max(1, ...rows.map((r) => r.sessions));
  return (
    <ul className="divide-y divide-line">
      {rows.map((r) => (
        <li key={r.key} className="px-4 py-2">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate">{r.label}</span>
            <span className="num shrink-0 text-[12px] text-fg-2">
              {num(r.sessions)} <span className="text-fg-3">· {pct(total ? (r.sessions / total) * 100 : null, 0)}</span>
              {extra && <span className="text-fg-3"> · {num(r.extra ?? 0)} {r.extra === 1 ? "compra" : "compras"}</span>}
            </span>
          </div>
          <div className="mt-1.5 h-1 w-full rounded-xs bg-surface-3"><div className="h-full rounded-xs bg-[var(--chart-2)]" style={{ width: `${Math.max(1, Math.round((r.sessions / max) * 100))}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}

export default async function Analytics({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  await requirePerm("loja.dashboard.read");
  const sp = await searchParams;
  const period = periodRange(sp.p);
  const grain = period.id === "hoje" ? "hour" : "day";
  const mode = lojaMode();
  let a;
  try {
    a = await analytics(period.from, period.to, grain);
  } catch (e) {
    return <LojaError error={e} />;
  }

  const head = (
    <PageHead eyebrow="Loja · Analytics" title="Analytics"
      desc={`Visitas, funil de compra e saúde da BORA Store, medidos pela própria loja (eventos no padrão GA4). Período: ${period.label.toLowerCase()}, horário de Brasília.`}
      right={<><ModeChip mode={mode} /><PeriodPicker value={period.id} /></>} />
  );
  if (!a) {
    return (
      <div className="p-4 md:p-6">{head}
        <div className="rounded-md border border-line bg-surface"><Empty title="Disponível só com a loja ligada ao banco.">No modo local a loja de teste não grava eventos de analytics.</Empty></div>
      </div>
    );
  }
  const f0 = a.funnel[0]?.sessions ?? 0;

  return (
    <div className="p-4 md:p-6">
      {head}
      {a.truncated && <p className="mb-3 rounded-sm border border-warning/40 bg-warning-soft px-3 py-2 text-[12.5px] text-warning">Muitos eventos no período: os números consideram os primeiros {num(a.rows)}. Escolha um período menor para ver tudo.</p>}

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat label="Visitantes únicos" value={num(a.visitors)} hint="Pessoas diferentes (identificador do navegador) no período." />
        <Stat label="Sessões" value={num(a.sessions)} hint="Visitas. Uma pessoa pode ter várias." />
        <Stat label="Page views" value={num(a.pageViews)} hint="Páginas vistas (page_view)." />
        <Stat label="Páginas por sessão" value={a.pagesPerSession == null ? "—" : dec(a.pagesPerSession, 1)} hint="Page views ÷ sessões." />
        <Stat label="Engajamento médio" value={dur(a.engagementSec)} hint={a.engagementSource === "duracao" ? "Sem eventos user_engagement: estimado pela duração da sessão (primeiro ao último evento)." : "Tempo com a página em foco (user_engagement) ÷ sessões."} />
        <Stat label="Conversão" value={pct(a.conversion, 1)} hint="Sessões com compra (purchase) ÷ sessões." />
        <Stat label="Receita" value={brl(a.revenueCents)} signal hint="Soma do valor dos eventos purchase, sem repetir transação. O valor oficial está no Painel (pedidos pagos)." />
        <Stat label="Ticket médio" value={a.ticketCents == null ? "—" : brl(a.ticketCents)} hint={`Receita ÷ compras (${num(a.purchases)}).`} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Panel eyebrow="Tráfego" title={grain === "hour" ? "Visitantes e sessões por hora" : "Visitantes e sessões por dia"} className="xl:col-span-2"
          right={<span className="mono flex items-center gap-3 text-[10.5px] text-fg-3"><span className="flex items-center gap-1"><span className="h-2 w-2 bg-[var(--chart-1)]" />visitantes</span><span className="flex items-center gap-1"><span className="h-2 w-2 bg-[var(--chart-2)]" />sessões</span></span>}>
          {a.sessions ? <TrafficChart data={a.series} grain={grain} /> : <Empty title="Nenhuma visita no período." />}
        </Panel>

        <Panel eyebrow="Agora" title="Últimos 5 minutos" right={<span className={cx("h-2 w-2 rounded-full", a.now.sessions ? "bg-signal" : "bg-surface-3")} aria-hidden />}>
          <p className="num text-[32px] font-medium leading-none tracking-tight">{num(a.now.sessions)}</p>
          <p className="mt-1 text-fg-3">{a.now.sessions === 1 ? "sessão ativa" : "sessões ativas"} · {num(a.now.visitors)} {a.now.visitors === 1 ? "visitante" : "visitantes"}</p>
          {a.now.pages.length > 0 && (
            <ul className="mt-3 divide-y divide-line border-t border-line">
              {a.now.pages.map((p) => (
                <li key={p.path} className="flex items-baseline justify-between gap-3 py-1.5">
                  <span className="mono min-w-0 truncate text-[12px]">{p.path}</span>
                  <span className="num shrink-0 text-fg-2">{num(p.sessions)}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-[11.5px] text-fg-3">Atualiza quando a página recarrega.</p>
        </Panel>
      </div>

      <Panel className="mt-4" eyebrow="E-commerce" title="Funil de compra" right={<span className="mono text-[10.5px] text-fg-3">sessões únicas</span>}>
        {f0 || a.funnel.some((s) => s.sessions) ? (
          <ol className="grid gap-3 md:grid-cols-5 md:gap-2">
            {a.funnel.map((s, i) => {
              const w = f0 ? (s.sessions / f0) * 100 : 0;
              const last = i === a.funnel.length - 1;
              return (
                <li key={s.id} className="min-w-0">
                  <div className="flex items-baseline justify-between gap-2 md:block">
                    <p className="eyebrow truncate">{i + 1}. {s.label}</p>
                    <p className="num text-[22px] font-medium leading-none tracking-tight md:mt-1.5">{num(s.sessions)}</p>
                  </div>
                  <div className="mt-2 h-16 w-full rounded-xs bg-surface-3 max-md:h-2">
                    <div className={cx("h-full rounded-xs md:ml-0", last ? "bg-signal" : "bg-[var(--chart-2)]")} style={{ width: `${Math.max(s.sessions ? 2 : 0, Math.round(w))}%` }} />
                  </div>
                  <p className="mono mt-1.5 text-[10.5px] text-fg-3">{i === 0 ? "início do funil" : `${pct(s.fromPrev, 0)} da etapa anterior · ${pct(s.fromFirst, 1)} do início`}</p>
                </li>
              );
            })}
          </ol>
        ) : <Empty title="Sem eventos de e-commerce no período." />}
        <p className="mt-3 text-[11.5px] text-fg-3">A sessão conta numa etapa quando fez essa e todas as anteriores (view_item → add_to_cart → begin_checkout → add_payment_info → purchase).</p>
      </Panel>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Panel eyebrow="Conteúdo" title="Principais páginas" pad={false}>
          {a.pages.length ? (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead><tr><th className={th}>Página</th><th className={`${th} text-right`}>Views</th><th className={`${th} text-right`}>Sessões</th></tr></thead>
                <tbody>
                  {a.pages.map((p) => (
                    <tr key={p.path} className="hover:bg-surface-2">
                      <td className={`${td} max-w-[360px]`}>
                        <span className="mono block truncate text-[12px]">{p.path}</span>
                        {p.title && <span className="block truncate text-[11px] text-fg-3">{p.title}</span>}
                      </td>
                      <td className={`${td} num text-right`}>{num(p.views)}</td>
                      <td className={`${td} num text-right text-fg-2`}>{num(p.sessions)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty title="Nenhuma página vista no período." />}
        </Panel>
        <Panel eyebrow="Aquisição" title="Origens" pad={false} right={<span className="mono text-[10.5px] text-fg-3">sessões · compras</span>}>
          <BarList rows={a.sources} total={a.sessions} empty="Sem sessões no período." extra />
          <p className="border-t border-line px-4 py-2 text-[11.5px] text-fg-3">utm_source / utm_medium da entrada; sem UTM, o site de onde veio; sem nada, “direto”.</p>
        </Panel>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <Panel eyebrow="Tecnologia" title="Dispositivos" pad={false}><BarList rows={a.devices} total={a.sessions} empty="Sem dados." /></Panel>
        <Panel eyebrow="Tecnologia" title="Navegadores" pad={false}><BarList rows={a.browsers} total={a.sessions} empty="Sem dados." /></Panel>
        <Panel eyebrow="Tecnologia" title="Sistemas" pad={false}><BarList rows={a.systems} total={a.sessions} empty="Sem dados." /></Panel>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Panel eyebrow="Lugar" title="Estados" pad={false}><BarList rows={a.regions} total={a.sessions} empty="Sem localização nos eventos." /></Panel>
        <Panel eyebrow="Lugar" title="Cidades" pad={false}><BarList rows={a.cities} total={a.sessions} empty="Sem localização nos eventos." /></Panel>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Panel eyebrow="Eventos" title="Mais frequentes" pad={false} className="xl:col-span-1">
          {a.events.length ? (
            <div className="max-h-[420px] overflow-y-auto">
              <table className="w-full">
                <thead className="sticky top-0 bg-surface"><tr><th className={th}>Evento</th><th className={`${th} text-right`}>Contagem</th><th className={`${th} text-right`}>Sessões</th></tr></thead>
                <tbody>
                  {a.events.map((e) => (
                    <tr key={e.name} className="hover:bg-surface-2">
                      <td className={`${td} mono text-[12px]`}>{e.name}</td>
                      <td className={`${td} num text-right`}>{num(e.count)}</td>
                      <td className={`${td} num text-right text-fg-2`}>{num(e.sessions)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty title="Nenhum evento no período." />}
        </Panel>

        <Panel eyebrow="Desempenho" title="Web vitals · p75" pad={false}>
          <ul className="divide-y divide-line">
            {a.vitals.map((v) => {
              const m = VITAL[v.name];
              return (
                <li key={v.name} className="flex items-center justify-between gap-3 px-4 py-2.5" title={m?.hint}>
                  <span className="min-w-0">
                    <span className="mono block text-[12px] font-medium">{m?.label ?? v.name}</span>
                    <span className="block truncate text-[11px] text-fg-3">{m?.hint} · {num(v.samples)} {v.samples === 1 ? "amostra" : "amostras"}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="num text-[16px] font-medium">{vitalValue(v)}</span>
                    {v.rating && <Chip tone={RATING[v.rating].tone}>{RATING[v.rating].label}</Chip>}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="border-t border-line px-4 py-2 text-[11.5px] text-fg-3">p75: 75% das visitas tiveram esse valor ou melhor (régua do Google).</p>
        </Panel>

        <Panel eyebrow="Saúde" title="Erros de JS recentes" pad={false} right={<span className="num text-[12px] text-fg-2">{num(a.events.filter((e) => ["js_error", "error", "exception"].includes(e.name)).reduce((n, e) => n + e.count, 0))}</span>}>
          {a.errors.length ? (
            <ul className="max-h-[420px] divide-y divide-line overflow-y-auto">
              {a.errors.map((e, i) => (
                <li key={`${e.at}-${i}`} className="px-4 py-2">
                  <p className="line-clamp-2 break-words text-[12.5px] text-danger">{e.message}</p>
                  <p className="mono mt-0.5 truncate text-[10.5px] text-fg-3">{dateTime(e.at)} · {e.path || "/"}{e.browser ? ` · ${e.browser}` : ""}</p>
                </li>
              ))}
            </ul>
          ) : <Empty title="Nenhum erro de JS no período." />}
        </Panel>
      </div>
    </div>
  );
}
