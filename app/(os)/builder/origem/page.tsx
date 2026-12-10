import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { SITE_ID, lpPublicUrl } from "@/lib/builder";
import { num, pct, ratio, periodRange, delta as deltaOf } from "@/lib/format";
import { PageHead, Panel, Empty, Stat, Bar, Chip, th, td, cx } from "@/components/ui";
import { OriginSeries } from "@/components/builder/Charts";
import { OriginFilters } from "./OriginFilters";
import { UtmBuilder } from "./UtmBuilder";
import { CHANNEL_LABEL, CHANNEL_ORDER, originInsights, sourceLabel } from "./insights";
import { loadOrigins } from "./load";

export const metadata = { title: "Origem" };

type Sp = { p?: string; toque?: string; uf?: string; fonte?: string; canal?: string; meio?: string; campanha?: string };

function qs(sp: Sp, patch: Partial<Record<keyof Sp, string | null>> = {}) {
  const next: Record<string, string | undefined> = {
    p: sp.p, toque: sp.toque, uf: sp.uf, fonte: sp.fonte, canal: sp.canal, meio: sp.meio, campanha: sp.campanha,
  };
  for (const [k, v] of Object.entries(patch)) next[k] = v ?? undefined;
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(next)) if (v) u.set(k, v);
  const s = u.toString();
  return s ? `/builder/origem?${s}` : "/builder/origem";
}

function Delta({ cur, prev }: { cur: number; prev: number }) {
  const d = deltaOf(cur, prev);
  if (prev === 0 && cur > 0) return <span className="text-fg-3">novo</span>;
  if (d == null) return null;
  return <span className="text-fg-3">{d > 0 ? "▲" : d < 0 ? "▼" : "■"} {pct(Math.abs(d), 0)}</span>;
}

function MixBar({ parts }: { parts: { key: string; n: number }[] }) {
  const total = parts.reduce((s, p) => s + p.n, 0);
  if (!total) return <div className="h-2 rounded-xs bg-surface-3" />;
  const top = parts[0]?.key;
  return (
    <div className="flex h-2.5 w-full overflow-hidden rounded-xs bg-surface-3" role="img" aria-label="Mix de canais">
      {parts.filter((p) => p.n > 0).map((p) => (
        <div
          key={p.key}
          title={`${CHANNEL_LABEL[p.key] ?? p.key}: ${p.n}`}
          className={p.key === top ? "bg-active" : "bg-fg-3"}
          style={{ width: `${(p.n / total) * 100}%`, opacity: p.key === top ? 1 : 0.45 }}
        />
      ))}
    </div>
  );
}

export default async function Origem({ searchParams }: { searchParams: Promise<Sp> }) {
  const a = await requirePerm("builder.analytics.read");
  const sp = await searchParams;
  const period = periodRange(sp.p);
  const touch = sp.toque === "primeiro" ? "first" : "last";
  const [d, site] = await Promise.all([
    loadOrigins(a, {
      from: period.from,
      to: period.to,
      touch,
      uf: sp.uf,
      fonte: sp.fonte,
      canal: sp.canal,
      meio: sp.meio,
      campanha: sp.campanha,
    }),
    a.db.schema("builder").from("sites").select("production_url").eq("id", SITE_ID).maybeSingle(),
  ]);
  const k = d.kpis;
  const total = k.leads;
  const insights = originInsights(d, period.label);
  const channels = CHANNEL_ORDER
    .map((id) => d.channels.find((c) => c.channel === id))
    .filter((c): c is NonNullable<typeof c> => !!c && c.leads > 0);
  const mix = [...d.channels].sort((x, y) => y.leads - x.leads);
  const maxSrc = d.by_source[0]?.leads ?? 0;
  const maxMed = d.by_medium[0]?.leads ?? 0;
  const maxUf = d.by_uf[0]?.leads ?? 0;
  const maxCamp = d.by_campaign[0]?.leads ?? 0;
  const maxPlat = d.platforms[0]?.leads ?? 0;
  const base = `${lpPublicUrl(site.data?.production_url)}/`;
  const conv = ratio(k.leads, k.visitors);
  const aSame = d.attribution;
  const eng = d.engagement;
  const funnel = d.funnel;
  const maxFunnel = funnel?.[0]?.n ?? 0;

  // Opções dos filtros: lista completa do recorte (antes do clique no select de fonte).
  // Usamos o próprio payload filtrado — ao limpar, as opções voltam.
  const sourceOpts = d.by_source.map((s) => ({ value: s.source, label: sourceLabel(s.source), n: s.leads }));
  const mediaOpts = d.by_medium.filter((m) => m.medium !== "—").map((m) => ({ value: m.medium, label: m.medium, n: m.leads }));
  const campOpts = [...new Map(d.by_campaign.map((c) => [c.campaign, { value: c.campaign, label: c.campaign, n: c.leads }])).values()];

  return (
    <div className="p-4 md:p-6">
      <PageHead
        eyebrow="Builder · Analytics"
        title="Origem"
        desc="De onde vêm visitas, cliques e cadastros. Atribuição por UTM (primeiro e último toque), funil da LP e plataformas — Instagram, WhatsApp, Meta e demais canais marcados nos links."
      />

      <OriginFilters
        period={period.id}
        touch={d.touch}
        uf={sp.uf}
        allowedUfs={a.ufs}
        fonte={sp.fonte}
        canal={sp.canal}
        meio={sp.meio}
        campanha={sp.campanha}
        sources={sourceOpts}
        media={mediaOpts}
        campaigns={campOpts}
      />

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4 xl:grid-cols-8">
        <Stat label="Cadastros" value={num(k.leads)} cur={k.leads} prev={k.leads_prev} signal hint="Cadastros novos no período, no toque selecionado." />
        <Stat label="Visitantes" value={num(k.visitors)} cur={k.visitors} prev={k.visitors_prev} hint="Navegadores distintos com page_view. Só aparece sem filtro de UF." />
        <Stat label="Conversão" value={pct(conv)} hint="Cadastros ÷ visitantes." />
        <Stat label="Com UTM" value={pct(ratio(k.identified, total), 0)} cur={k.identified} prev={k.identified_prev} hint="Cadastros cuja fonte não é (direto)." />
        <Stat label="Por indicação" value={pct(ratio(k.referred, total), 0)} cur={k.referred} prev={k.referred_prev} hint="Cadastros com código de quem indicou." />
        <Stat label="Cliques CTA" value={num(eng.visible ? eng.cta_click : null)} hint="Eventos cta_click na LP no período." />
        <Stat label="Shares" value={num(eng.visible ? eng.shares : null)} cur={eng.shares} prev={eng.shares_prev} hint="share_instagram + share_whatsapp + share_copy." />
        <Stat label="Link indicação" value={num(eng.ref_clicks)} cur={eng.ref_clicks} prev={eng.ref_clicks_prev} hint="Cliques em links pessoais de indicação." />
      </div>

      {!d.events_visible && (
        <p className="mt-3 rounded-sm border border-line bg-surface px-3 py-2 text-fg-3">
          Visitas, funil, cliques e conversão por fonte não têm UF. Eles aparecem só sem filtro de UF e para quem tem analytics sem escopo.
        </p>
      )}

      <div className="mt-4 grid gap-4 xl:grid-cols-12">
        <Panel eyebrow="Leitura" title="O que os números dizem" className="xl:col-span-5">
          <ol className="space-y-3">
            {insights.map((i) => (
              <li key={i.kicker} className="border-b border-line pb-3 last:border-0 last:pb-0">
                <p className="eyebrow">{i.kicker}</p>
                <p className="mt-1 text-fg-2">{i.text}</p>
              </li>
            ))}
          </ol>
        </Panel>

        <Panel eyebrow="Funil" title="Visita → cadastro → indicação" className="xl:col-span-4">
          {funnel ? (
            <ol className="space-y-3">
              {funnel.map((s, i) => (
                <li key={s.step}>
                  <div className="mb-1 flex items-baseline justify-between gap-2">
                    <span className="text-fg-2">{s.label}</span>
                    <span className="num text-fg">
                      {num(s.n)}
                      {i > 0 && <span className="text-fg-3"> · {pct(ratio(s.n, funnel[i - 1]!.n))}</span>}
                    </span>
                  </div>
                  <Bar value={s.n} max={maxFunnel} />
                </li>
              ))}
            </ol>
          ) : (
            <Empty title={d.events_visible ? "Sem eventos no período." : "Funil indisponível com filtro de UF."} />
          )}
        </Panel>

        <Panel eyebrow="Canais" title={`${num(total)} cadastros no mix`} className="xl:col-span-3">
          <MixBar parts={mix.map((c) => ({ key: c.channel, n: c.leads }))} />
          <ul className="mt-3 space-y-2.5">
            {channels.map((c) => {
              const on = sp.canal === c.channel;
              return (
                <li key={c.channel}>
                  <Link href={qs(sp, { canal: on ? null : c.channel })} className={cx("block rounded-sm px-1 py-0.5 hover:bg-surface-2", on && "bg-surface-2")}>
                    <div className="mb-1 flex justify-between gap-2">
                      <span>{CHANNEL_LABEL[c.channel] ?? c.channel}</span>
                      <span className="num text-fg-2">{num(c.leads)} <span className="text-fg-3">· {pct(ratio(c.leads, total), 0)}</span></span>
                    </div>
                    <Bar value={c.leads} max={mix[0]?.leads ?? 0} />
                  </Link>
                </li>
              );
            })}
          </ul>
          {!mix.length && <Empty title="Sem cadastros no período." />}
        </Panel>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-12">
        <Panel eyebrow="Plataformas" title="Instagram, WhatsApp e demais canais" className="xl:col-span-5"
          right={<span className="num text-[11px] text-fg-3">{num(d.platforms.length)} ativas</span>}>
          <p className="mb-3 text-[12px] text-fg-3">
            Agrupa aliases UTM (ex.: <span className="mono">ig</span> e <span className="mono">instagram</span>). Dados da LP — não da API da Meta.
          </p>
          {d.platforms.length ? (
            <ul className="space-y-3">
              {d.platforms.map((p) => (
                <li key={p.id}>
                  <Link
                    href={qs(sp, { fonte: p.sources[0] === sp.fonte ? null : p.sources[0]! })}
                    className="block rounded-sm px-1 py-0.5 hover:bg-surface-2"
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2">
                        <span className="font-medium text-fg">{p.label}</span>
                        <span className="mono text-[10px] text-fg-3">{p.sources.join(" · ")}</span>
                      </span>
                      <span className="num">{num(p.leads)} <span className="text-fg-3">· {pct(ratio(p.leads, total), 0)}</span></span>
                    </div>
                    <Bar value={p.leads} max={maxPlat} />
                    <p className="mt-1 num text-[11px] text-fg-3">
                      {pct(ratio(p.leads, p.visitors))} conv. · {pct(ratio(p.answered, p.leads), 0)} resp. · {pct(ratio(p.referred, p.leads), 0)} indic.
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="Nenhuma plataforma marcada com UTM no período. Use o gerador de links abaixo." />
          )}
        </Panel>

        <Panel eyebrow="Engajamento" title="Cliques e compartilhamentos" className="xl:col-span-3">
          {eng.visible ? (
            <ul className="space-y-3">
              {[
                { label: "Visitas (page_view)", n: eng.page_view },
                { label: "Começou cadastro", n: eng.form_started },
                { label: "Cadastrou", n: eng.form_completed },
                { label: "Clique em CTA", n: eng.cta_click },
                { label: "Share Instagram", n: eng.share_instagram },
                { label: "Share WhatsApp", n: eng.share_whatsapp },
                { label: "Copiou link", n: eng.share_copy },
                { label: "Clique indicação", n: eng.ref_clicks ?? eng.referral_click },
              ].map((row) => (
                <li key={row.label}>
                  <div className="mb-1 flex justify-between gap-2 text-[13px]">
                    <span className="text-fg-2">{row.label}</span>
                    <span className="num">{num(row.n)}</span>
                  </div>
                  <Bar value={row.n ?? 0} max={Math.max(eng.page_view, eng.cta_click, eng.shares, 1)} />
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="Engajamento indisponível com filtro de UF." />
          )}
        </Panel>

        <Panel eyebrow={d.grain === "hour" ? "Por hora" : "Por dia"} title="Cadastros com UTM e direto" className="xl:col-span-4"
          right={<span className="mono flex items-center gap-3 text-[11px] text-fg-3"><span className="flex items-center gap-1.5"><i className="h-2 w-2 bg-[var(--chart-1)]" />com UTM</span><span className="flex items-center gap-1.5"><i className="h-2 w-2 bg-[var(--chart-3)]" />direto</span></span>}>
          {d.series.some((s) => s.leads > 0) ? <OriginSeries data={d.series} grain={d.grain} /> : <Empty title="Sem cadastros no período." />}
        </Panel>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Panel eyebrow="Fontes" title={d.touch === "first" ? "Primeiro toque" : "Último toque"}>
          <ul className="space-y-2.5">
            {d.by_source.map((s) => {
              const on = sp.fonte === s.source;
              return (
                <li key={s.source}>
                  <Link href={qs(sp, { fonte: on ? null : s.source })} className={cx("block rounded-sm px-1 py-0.5 hover:bg-surface-2", on && "bg-surface-2")}>
                    <div className="mb-1 flex justify-between gap-2">
                      <span className={on ? "text-fg" : ""}>{sourceLabel(s.source)}{s.source !== sourceLabel(s.source) && <span className="ml-1 mono text-[10px] text-fg-3">{s.source}</span>}</span>
                      <span className="num">{num(s.leads)} <span className="text-fg-3">· {pct(ratio(s.leads, total), 0)}</span> <Delta cur={s.leads} prev={s.leads_prev} /></span>
                    </div>
                    <Bar value={s.leads} max={maxSrc} />
                    <p className="mt-1 num text-[11px] text-fg-3">
                      {pct(ratio(s.leads, s.visitors))} conv. · {pct(ratio(s.answered, s.leads), 0)} resp. · {pct(ratio(s.referred, s.leads), 0)} indic.
                    </p>
                  </Link>
                </li>
              );
            })}
          </ul>
          {!d.by_source.length && <Empty title="Sem cadastros no período." />}
        </Panel>

        <Panel eyebrow="Jornada" title="Primeiro toque → último toque"
          right={<span className="num text-[11px] text-fg-3">{num(aSame.changed)} mudaram · {num(aSame.same)} iguais</span>}>
          <p className="mb-3 text-[12px] text-fg-3">Independente do toque selecionado: compara a primeira visita com o cadastro.</p>
          <ul className="space-y-2">
            {d.journeys.map((j) => (
              <li key={`${j.first}→${j.last}`} className="flex items-center justify-between gap-2 border-b border-line py-1.5 last:border-0">
                <span className="min-w-0 truncate">
                  <span className="text-fg">{sourceLabel(j.first)}</span>
                  <span className="mx-1.5 text-fg-3">→</span>
                  <span className="text-fg">{sourceLabel(j.last)}</span>
                  {j.assisted && <Chip tone="outline" className="ml-2">assistido</Chip>}
                </span>
                <span className="num shrink-0">{num(j.n)} <span className="text-fg-3">· {pct(ratio(j.n, total), 0)}</span></span>
              </li>
            ))}
          </ul>
          {!d.journeys.length && <Empty title="Sem jornada no período." />}
        </Panel>

        <Panel eyebrow="Meios" title="utm_medium">
          <ul className="space-y-2.5">
            {d.by_medium.map((m) => {
              const on = sp.meio === m.medium;
              return (
                <li key={m.medium}>
                  <Link href={qs(sp, { meio: on || m.medium === "—" ? null : m.medium })} className={cx("block rounded-sm px-1 py-0.5 hover:bg-surface-2", on && "bg-surface-2")}>
                    <div className="mb-1 flex justify-between gap-2">
                      <span className="mono text-[12px]">{m.medium}</span>
                      <span className="num">{num(m.leads)} <span className="text-fg-3">· {pct(ratio(m.leads, total), 0)}</span></span>
                    </div>
                    <Bar value={m.leads} max={maxMed} />
                    <p className="mt-1 num text-[11px] text-fg-3">{pct(ratio(m.leads, m.visitors))} conv.</p>
                  </Link>
                </li>
              );
            })}
          </ul>
          {!d.by_medium.length && <Empty title="Sem meios no período." />}
        </Panel>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Panel eyebrow="Campanhas" title="utm_campaign" pad={false} className={d.by_content.length || (d.paths && d.paths.length) ? "xl:col-span-2" : "xl:col-span-3"}>
          {d.by_campaign.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px]">
                <thead><tr>
                  <th className={th}>Campanha</th><th className={th}>Fonte · meio</th>
                  <th className={`${th} w-[28%]`}>Cadastros</th>
                  <th className={`${th} text-right`}>Cad.</th>
                  <th className={`${th} text-right`}>Conv.</th>
                  <th className={`${th} text-right`}>Resp.</th>
                </tr></thead>
                <tbody>
                  {d.by_campaign.map((c) => {
                    const on = sp.campanha === c.campaign;
                    return (
                      <tr key={`${c.campaign}-${c.source}-${c.medium}`} className={cx("hover:bg-surface-2", on && "bg-surface-2")}>
                        <td className={`${td} mono text-[12px]`}>
                          <Link href={qs(sp, { campanha: on ? null : c.campaign })} className="hover:underline">{c.campaign}</Link>
                        </td>
                        <td className={`${td} text-fg-2`}>{sourceLabel(c.source)} <span className="text-fg-3">· {c.medium}</span></td>
                        <td className={td}><Bar value={c.leads} max={maxCamp} /></td>
                        <td className={`${td} num text-right`}>{num(c.leads)}</td>
                        <td className={`${td} num text-right text-fg-3`}>{pct(ratio(c.leads, c.visitors))}</td>
                        <td className={`${td} num text-right text-fg-3`}>{pct(ratio(c.answered, c.leads), 0)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <Empty title="Nenhuma campanha nomeada no período." />}
        </Panel>

        <Panel eyebrow="Praças" title="Onde cada fonte converte" pad={false}>
          <ul>
            {d.by_uf.map((u) => (
              <li key={u.uf} className="flex items-center gap-3 border-b border-line px-4 py-2 last:border-0">
                <span className="mono w-8 text-fg">{u.uf}</span>
                <Bar value={u.leads} max={maxUf} className="flex-1" />
                <span className="num w-8 text-right">{num(u.leads)}</span>
                <span className="w-28 truncate text-right text-[12px] text-fg-3">{sourceLabel(u.top_source)} {pct(ratio(u.top_leads, u.leads), 0)}</span>
              </li>
            ))}
          </ul>
          {!d.by_uf.length && <Empty title="Sem cadastros no período." />}
        </Panel>
      </div>

      {d.by_content.length > 0 && (
        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          <Panel eyebrow="Criativos" title="utm_content" pad={false}>
            <ul>
              {d.by_content.map((c) => (
                <li key={`${c.content}-${c.campaign}-${c.source}`} className="flex items-baseline justify-between gap-3 border-b border-line px-4 py-2 last:border-0">
                  <span className="min-w-0">
                    <span className="mono text-[12px] text-fg">{c.content}</span>
                    <span className="mt-0.5 block truncate text-[11px] text-fg-3">{sourceLabel(c.source)} · {c.campaign}</span>
                  </span>
                  <span className="num shrink-0">{num(c.leads)} <span className="text-fg-3">· {pct(ratio(c.leads, c.visitors))}</span></span>
                </li>
              ))}
            </ul>
          </Panel>
          {d.paths && d.paths.length > 0 && (
            <Panel eyebrow="Entrada" title="Páginas com visita" pad={false}>
              <ul>
                {d.paths.map((p) => (
                  <li key={p.path} className="flex justify-between gap-3 border-b border-line px-4 py-2 last:border-0">
                    <span className="mono truncate text-[12px]">{p.path}</span>
                    <span className="num text-fg-2">{num(p.visitors)}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      )}

      {d.paths && d.paths.length > 0 && !d.by_content.length && (
        <div className="mt-4">
          <Panel eyebrow="Entrada" title="Páginas com visita" pad={false}>
            <ul className="grid gap-0 sm:grid-cols-2 xl:grid-cols-4">
              {d.paths.map((p) => (
                <li key={p.path} className="flex justify-between gap-3 border-b border-line px-4 py-2 last:border-0 sm:even:border-l">
                  <span className="mono truncate text-[12px]">{p.path}</span>
                  <span className="num text-fg-2">{num(p.visitors)}</span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      )}

      <div className="mt-4">
        <Panel eyebrow="Detalhe" title="Fonte, meio, campanha, conteúdo e termo" pad={false}
          right={<span className="num text-[11px] text-fg-3">{num(d.rows.length)} combinações</span>}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px]">
              <thead><tr>
                <th className={th}>Fonte</th><th className={th}>Meio</th><th className={th}>Campanha</th>
                <th className={th}>Conteúdo</th><th className={th}>Termo</th>
                <th className={`${th} text-right`}>Visitantes</th><th className={`${th} text-right`}>Cadastros</th>
                <th className={`${th} text-right`}>Δ</th>
                <th className={`${th} text-right`}>Conv.</th>
                <th className={`${th} text-right`}>Resp.</th>
                <th className={`${th} text-right`}>Fund.</th>
                <th className={`${th} text-right`}>Indic.</th>
              </tr></thead>
              <tbody>
                {d.rows.map((r, i) => (
                  <tr key={i} className="hover:bg-surface-2">
                    <td className={td}>
                      <Link href={`/builder/cadastros?origem=${encodeURIComponent(r.source)}`} className="hover:underline">{sourceLabel(r.source)}</Link>
                    </td>
                    <td className={`${td} text-fg-2`}>{r.medium}</td>
                    <td className={`${td} mono text-[12px] text-fg-2`}>{r.campaign}</td>
                    <td className={`${td} mono text-[12px] text-fg-3`}>{r.content}</td>
                    <td className={`${td} mono text-[12px] text-fg-3`}>{r.term}</td>
                    <td className={`${td} num text-right text-fg-2`}>{num(r.visitors)}</td>
                    <td className={`${td} num text-right`}>{num(r.leads)}</td>
                    <td className={`${td} num text-right`}><Delta cur={r.leads} prev={r.leads_prev} /></td>
                    <td className={`${td} num text-right text-fg-3`}>{pct(ratio(r.leads, r.visitors))}</td>
                    <td className={`${td} num text-right text-fg-3`}>{pct(ratio(r.answered, r.leads), 0)}</td>
                    <td className={`${td} num text-right text-fg-3`}>{num(r.founders)}</td>
                    <td className={`${td} num text-right text-fg-3`}>{pct(ratio(r.referred, r.leads), 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!d.rows.length && <Empty title="Sem cadastros no período." />}
        </Panel>
      </div>

      <div className="mt-4"><UtmBuilder base={base} /></div>
    </div>
  );
}
