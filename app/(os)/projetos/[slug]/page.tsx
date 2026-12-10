import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ExternalLink } from "lucide-react";
import { requirePerm } from "@/lib/auth";
import { ago, dateTime, num, pct, periodRange } from "@/lib/format";
import { Chip, Empty, KV, LinkButton, PageHead, Panel, Stat, cx, th, td } from "@/components/ui";
import { snapshot } from "@/lib/projetos/store";
import { liveDeploys } from "@/lib/projetos/vercel";
import { STATUS_LABEL, type PConfig, type PProject, type PSnapshot } from "@/lib/projetos/types";
import { TRI_DEFAULTS, TRI_REQUIRED_ENV, TRI_SECTIONS, type TriKey } from "@/lib/projetos/configs/bora-triathlon";
import { ModeChip, ProjetosError, StatusChip } from "../parts";
import { ItemList, ProjectEditor } from "../forms";
import { CoachEditor, CommercialEditor, LinksEditor } from "../configs";

type Tab = "visao" | "config" | "numeros" | "deploys";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  try {
    const s = await snapshot();
    return { title: `${s.projects.find((p) => p.slug === slug)?.name ?? "Projeto"} · Projetos Bora` };
  } catch {
    return { title: "Projetos Bora" };
  }
}

export default async function ProjetoPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ aba?: string }> }) {
  const a = await requirePerm("proj.read");
  const { slug } = await params;
  const sp = await searchParams;
  let snap: PSnapshot;
  try {
    snap = await snapshot();
  } catch (e) {
    return <ProjetosError error={e} />;
  }
  const p = snap.projects.find((x) => x.slug === slug);
  if (!p) notFound();
  const folder = snap.folders.find((f) => f.id === p.folderId);

  const tabs: { id: Tab; label: string; show: boolean }[] = [
    { id: "visao", label: "Visão geral", show: true },
    { id: "config", label: "Configurações do site", show: p.configSchema === "bora-triathlon" },
    { id: "numeros", label: "Números", show: !!p.metrics },
    { id: "deploys", label: "Deploys e ambiente", show: !!(p.vercelProject || p.codePath) && a.perms.has("proj.deploys.read") },
  ];
  const visible = tabs.filter((t) => t.show);
  const tab: Tab = visible.find((t) => t.id === sp.aba)?.id ?? "visao";

  return (
    <div className="p-4 md:p-6">
      <Link href={`/projetos${folder ? `?pasta=${folder.id}` : ""}`} className="press mb-3 inline-flex min-h-10 items-center gap-1 text-[12px] text-fg-3 hover:text-fg md:min-h-0">
        <ChevronLeft size={14} /> {folder?.name ?? "Projetos"}
      </Link>
      <PageHead
        eyebrow={`Projetos Bora · ${folder?.name ?? ""}`}
        title={p.name}
        desc={p.summary || undefined}
        right={
          <>
            <ModeChip mode={snap.mode} />
            <StatusChip status={p.status} />
            {p.siteUrl && (
              <LinkButton href={p.siteUrl} prefetch={false}>
                <ExternalLink size={13} /> Abrir o site
              </LinkButton>
            )}
          </>
        }
      />

      <nav className="-mx-4 mb-4 flex gap-1 overflow-x-auto border-b border-line px-4 md:mx-0 md:px-0" aria-label="Seções do projeto">
        {visible.map((t) => (
          <Link
            key={t.id}
            href={`/projetos/${p.slug}${t.id === "visao" ? "" : `?aba=${t.id}`}`}
            aria-current={tab === t.id ? "page" : undefined}
            className={cx("-mb-px flex min-h-11 shrink-0 items-center border-b-2 px-3 text-[12.5px] md:min-h-9", tab === t.id ? "border-active text-fg" : "border-transparent text-fg-3 hover:text-fg")}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "visao" && <Overview p={p} snap={snap} canEdit={a.perms.has("proj.edit")} />}
      {tab === "config" && <Configs p={p} snap={snap} canEdit={a.perms.has("proj.config.edit")} />}
      {tab === "numeros" && <Numbers p={p} perms={a.perms} />}
      {tab === "deploys" && <Deploys p={p} snap={snap} />}
    </div>
  );
}

// ================================================================ Visão geral
function Overview({ p, snap, canEdit }: { p: PProject; snap: PSnapshot; canEdit: boolean }) {
  const items = snap.items.filter((i) => i.projectId === p.id);
  const pend = items.filter((i) => i.kind === "pendencia").sort((x, y) => Number(x.done) - Number(y.done));
  const dec = items.filter((i) => i.kind === "decisao").sort((x, y) => (y.date > x.date ? 1 : -1));
  const marcos = items.filter((i) => i.kind === "marco").sort((x, y) => (y.date > x.date ? 1 : -1));
  const openCount = pend.filter((i) => !i.done).length;
  return (
    <div className="grid gap-3 xl:grid-cols-12">
      <div className="grid gap-3 xl:col-span-8">
        <div className="grid gap-3 md:grid-cols-2">
          <Panel eyebrow="Onde parei" title="Situação">
            <Prose text={p.whereStopped} empty="Ainda sem registro de onde parou." />
          </Panel>
          <Panel eyebrow="Próximo passo" title="O que vem agora">
            <Prose text={p.nextStep} empty="Defina o próximo passo na ficha." signal />
          </Panel>
        </div>
        <Panel eyebrow="Pendências" title={`${openCount} ${openCount === 1 ? "aberta" : "abertas"} de ${pend.length}`}>
          <ItemList projectId={p.id} kind="pendencia" items={pend} canEdit={canEdit} />
        </Panel>
        <Panel eyebrow="Decisões" title="O que foi decidido e por quê">
          <ItemList projectId={p.id} kind="decisao" items={dec} canEdit={canEdit} />
        </Panel>
        {canEdit && (
          <Panel eyebrow="Ficha" title="Editar o projeto">
            <ProjectEditor project={p} folders={snap.folders} />
          </Panel>
        )}
      </div>
      <div className="grid content-start gap-3 xl:col-span-4">
        <Panel eyebrow="Ficha" title="Resumo">
          <KV k="Status" v={STATUS_LABEL[p.status]} />
          <KV k="Pasta" v={snap.folders.find((f) => f.id === p.folderId)?.name ?? "—"} />
          <KV k="Empresa" v={p.company} />
          {p.codePath && <KV k="Código" v={p.codePath} mono />}
          {p.vercelProject && <KV k="Vercel" v={p.vercelProject} mono />}
          <KV k="Atualizado" v={`${ago(p.updatedAt)} · ${p.updatedBy}`} />
          {p.people && <p className="mt-3 text-[12.5px] leading-relaxed text-fg-2">{p.people}</p>}
          {!canEdit && p.objective && <p className="mt-3 border-t border-line pt-3 text-[12.5px] leading-relaxed text-fg-2">{p.objective}</p>}
        </Panel>
        {p.links.length > 0 && (
          <Panel eyebrow="Links" title="Onde está cada coisa" pad={false}>
            <ul className="divide-y divide-line">
              {p.links.map((l, i) => (
                <li key={i}>
                  <a href={l.url} target="_blank" rel="noreferrer" className="press flex min-h-11 items-center justify-between gap-3 px-4 text-[12.5px] text-fg-2 hover:bg-surface-2 hover:text-fg md:min-h-9">
                    <span className="truncate">{l.label}</span>
                    <ExternalLink size={12} className="shrink-0 text-fg-3" />
                  </a>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        <Panel eyebrow="Marcos" title="Linha do tempo">
          <ItemList projectId={p.id} kind="marco" items={marcos.slice(0, 30)} canEdit={canEdit} />
        </Panel>
      </div>
    </div>
  );
}

function Prose({ text, empty, signal }: { text: string; empty: string; signal?: boolean }) {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return <p className="text-fg-3">{empty}</p>;
  return (
    <div className={cx("grid gap-1.5 text-[13px] leading-relaxed", signal ? "text-fg" : "text-fg-2")}>
      {lines.map((l, i) =>
        /^[-*] /.test(l) ? (
          <p key={i} className="flex gap-2">
            <span className="text-fg-3">·</span>
            <span>{l.replace(/^[-*] /, "")}</span>
          </p>
        ) : (
          <p key={i}>{l}</p>
        ),
      )}
    </div>
  );
}

// ================================================================ Configurações
function current<K extends TriKey>(configs: PConfig[], projectId: string, key: K) {
  const c = configs.find((x) => x.projectId === projectId && x.key === key);
  const parsed = c ? TRI_SECTIONS[key].schema.safeParse(c.value) : null;
  return {
    value: (parsed?.success ? parsed.data : structuredClone(TRI_DEFAULTS[key])) as (typeof TRI_DEFAULTS)[K],
    meta: { version: c?.version ?? 0, updatedAt: c?.updatedAt ?? null, updatedBy: c?.updatedBy ?? null },
    invalid: !!c && !parsed?.success,
  };
}

function Configs({ p, snap, canEdit }: { p: PProject; snap: PSnapshot; canEdit: boolean }) {
  const com = current(snap.configs, p.id, "commercial");
  const lin = current(snap.configs, p.id, "links");
  const coa = current(snap.configs, p.id, "coach");
  const hist = snap.history.filter((h) => h.projectId === p.id).slice(0, 15);
  const env = snap.deploys.find((d) => d.projectId === p.id)?.env ?? [];
  const siteHasDb = env.some((e) => e.key === "SUPABASE_URL" && e.target.includes("production"));
  return (
    <div className="grid gap-3 xl:grid-cols-12">
      <div className="grid gap-3 xl:col-span-8">
        {[com, lin, coa].some((x) => x.invalid) && (
          <p className="rounded-md border border-warning/40 bg-warning-soft px-4 py-3 text-[12.5px] text-warning">
            Uma configuração salva não passou na conferência e o site está usando o padrão do código. Revise e salve de novo.
          </p>
        )}
        <CommercialEditor projectId={p.id} value={com.value} meta={com.meta} canEdit={canEdit} />
        <LinksEditor projectId={p.id} value={lin.value} meta={lin.meta} canEdit={canEdit} />
        <CoachEditor projectId={p.id} value={coa.value} meta={coa.meta} canEdit={canEdit} />
      </div>
      <div className="grid content-start gap-3 xl:col-span-4">
        <Panel eyebrow="Como o site lê" title="Ligação com o site">
          <div className="grid gap-2 text-[12.5px] leading-relaxed text-fg-2">
            {snap.mode === "local" ? (
              <p>Modo local: o site em <span className="mono">localhost:3520</span> lê o mesmo arquivo do OS (<span className="mono">PROJETOS_LOCAL_FILE</span>) a cada carregamento.</p>
            ) : (
              <p>O site lê estas configurações do banco do BORA OS (função <span className="mono">projetos.site_config</span>) a cada 5 minutos, ou na hora quando o aviso de atualização está ligado.</p>
            )}
            <p className={siteHasDb ? "text-fg-2" : "text-warning"}>
              {siteHasDb
                ? "O site publicado tem o banco ligado: o que for salvo aqui vale no ar."
                : "O site publicado ainda não tem o banco ligado (falta SUPABASE_URL em produção). Ele segue com o padrão do código até a ligação."}
            </p>
            <p className="text-fg-3">Sem valor salvo ou com erro de leitura, o site usa o padrão do código. Nada some do ar por falha aqui.</p>
          </div>
        </Panel>
        <Panel eyebrow="Histórico" title="Últimas mudanças" pad={false}>
          {hist.length === 0 ? (
            <Empty title="Nenhuma mudança salva ainda." />
          ) : (
            <ul className="divide-y divide-line">
              {hist.map((h, i) => (
                <li key={i} className="flex items-baseline justify-between gap-3 px-4 py-2.5 text-[12.5px]">
                  <span className="min-w-0">
                    <span className="text-fg">{TRI_SECTIONS[h.key as TriKey]?.label ?? h.key}</span>
                    <span className="mono ml-2 text-[11px] text-fg-3">v{h.version}</span>
                    <span className="block truncate text-fg-3">{h.by}</span>
                  </span>
                  <span className="mono shrink-0 text-[11px] text-fg-3">{dateTime(h.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}

// ================================================================ Números
async function Numbers({ p, perms }: { p: PProject; perms: Set<string> }) {
  const period = periodRange("30d");
  if (p.metrics === "triathlon") {
    if (!perms.has("tri.dashboard.read")) return <NoAccess module="Triathlon" />;
    try {
      const { snapshot: triSnap } = await import("@/lib/triathlon/store");
      const { kpis, funnel } = await import("@/lib/triathlon/metrics");
      const s = await triSnap();
      const k = kpis(s, new Date(period.from), new Date(period.to));
      const f = funnel(s.athletes);
      const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
      return (
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4 xl:grid-cols-7">
            <Stat label="Visitas" value={num(k.visits)} cur={k.visits} prev={k.visitsPrev} />
            <Stat label="Leads" value={num(k.leads)} cur={k.leads} prev={k.leadsPrev} />
            <Stat label="Diagnósticos" value={num(k.completed)} cur={k.completed} prev={k.completedPrev} signal />
            <Stat label="Conclusão" value={pct(k.completionRate)} />
            <Stat label="Avaliações" value={num(k.contacts)} cur={k.contacts} prev={k.contactsPrev} />
            <Stat label="Alunos" value={num(k.students)} />
            <Stat label="Receita" value={brl(k.revenue)} />
          </div>
          <Panel eyebrow="Funil · total" title="Da identificação ao aluno ativo" right={<LinkButton href="/triathlon">Painel completo</LinkButton>}>
            <ul className="grid gap-1.5">
              {f.map((x) => (
                <li key={x.id} className="flex items-baseline justify-between gap-3 border-b border-line py-1.5 text-[12.5px] last:border-0">
                  <span className="text-fg-2">{x.label}</span>
                  <span className="mono text-fg">{num(x.count)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[11.5px] text-fg-3">Visitas, leads, diagnósticos e avaliações: últimos 30 dias, comparados aos 30 anteriores. {s.mode === "local" ? "Modo local: dados de teste da página." : ""}</p>
          </Panel>
        </div>
      );
    } catch {
      return <Unavailable what="os números do Triathlon" hint="O banco ainda não tem o schema tri, ou TRI_LOCAL_DIR não aponta para a pasta do site." />;
    }
  }
  if (p.metrics === "loja") {
    if (!perms.has("loja.dashboard.read")) return <NoAccess module="Loja" />;
    try {
      const { snapshot: lojaSnap } = await import("@/lib/loja/store");
      const { kpis } = await import("@/lib/loja/metrics");
      const s = await lojaSnap();
      const k = kpis(s.orders, period.from, period.to);
      const brl = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
      return (
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <Stat label="Receita · 30 dias" value={brl(k.revenue)} cur={k.revenue} prev={k.revenuePrev} signal />
            <Stat label="Pedidos pagos" value={num(k.paid)} cur={k.paid} prev={k.paidPrev} />
            <Stat label="Ticket médio" value={k.ticket == null ? "—" : brl(k.ticket)} />
            <Stat label="Peças vendidas" value={num(k.pieces)} />
            <Stat label="Aguardando pagamento" value={num(k.pendingCount)} hint={brl(k.pendingCents)} />
            <Stat label="Para retirar" value={num(k.toPickup)} />
            <Stat label="Retirados" value={num(k.pickedUp)} />
            <Stat label="Conversão" value={pct(k.conversion)} hint="Pedidos criados que foram pagos." />
          </div>
          <div>
            <LinkButton href="/loja">Painel completo da Loja</LinkButton>
          </div>
        </div>
      );
    } catch {
      return <Unavailable what="os números da Loja" hint="O banco ainda não tem o schema loja, ou LOJA_LOCAL_DIR não aponta para a pasta da loja." />;
    }
  }
  return null;
}

function NoAccess({ module }: { module: string }) {
  return (
    <div className="rounded-md border border-line bg-surface">
      <Empty title={`Os números ficam no módulo ${module}.`}>Seu papel não inclui o painel desse módulo. Peça acesso a um administrador.</Empty>
    </div>
  );
}
function Unavailable({ what, hint }: { what: string; hint: string }) {
  return (
    <div className="rounded-md border border-line bg-surface">
      <Empty title={`Não foi possível carregar ${what}.`}>{hint}</Empty>
    </div>
  );
}

// ================================================================ Deploys e ambiente
async function Deploys({ p, snap }: { p: PProject; snap: PSnapshot }) {
  const live = await liveDeploys(p);
  const stored = snap.deploys.find((d) => d.projectId === p.id) ?? null;
  const d = live ?? stored;
  const env = d?.env ?? [];
  const inProd = (k: string) => env.some((e) => e.key === k && e.target.includes("production"));
  const required = p.configSchema === "bora-triathlon" ? TRI_REQUIRED_ENV : [];
  const lastProd = d?.deployments.find((x) => x.target === "production");
  return (
    <div className="grid gap-3 xl:grid-cols-12">
      <div className="grid content-start gap-3 xl:col-span-7">
        <Panel
          eyebrow="Publicações"
          title={d ? `Últimas ${d.deployments.length}` : "Sem leitura"}
          pad={false}
          right={d && <Chip tone="outline">{live ? "ao vivo · API da Vercel" : `retrato da CLI · ${ago(d.at)}`}</Chip>}
        >
          {!d || d.deployments.length === 0 ? (
            <Empty title="Nenhuma publicação lida ainda.">
              Rode <span className="mono">node scripts/projetos-sync-vercel.mjs .data/projetos.json</span> na máquina com a CLI da Vercel, ou configure <span className="mono">VERCEL_TOKEN</span> e <span className="mono">VERCEL_TEAM_ID</span> no OS.
            </Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead>
                  <tr>
                    <th className={th}>Quando</th>
                    <th className={th}>Ambiente</th>
                    <th className={th}>Estado</th>
                    <th className={th}>Endereço</th>
                  </tr>
                </thead>
                <tbody>
                  {d.deployments.map((x) => (
                    <tr key={x.url}>
                      <td className={cx(td, "text-fg-2")} title={dateTime(x.createdAt)}>{ago(x.createdAt)}</td>
                      <td className={td}>{x.target === "production" ? <Chip tone="signal">produção</Chip> : <Chip>prévia</Chip>}</td>
                      <td className={td}>
                        <Chip tone={/ERROR|CANCELED/i.test(x.state) ? "danger" : /BUILDING|QUEUED|INITIALIZING/i.test(x.state) ? "warning" : "neutral"}>{stateLabel(x.state)}</Chip>
                      </td>
                      <td className={cx(td, "max-w-[260px] truncate")}>
                        <a href={x.url} target="_blank" rel="noreferrer" className="mono text-[11.5px] text-fg-3 hover:text-fg">{x.url.replace("https://", "")}</a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
        <Panel eyebrow="Ambiente" title="Onde o projeto mora">
          {p.siteUrl && <KV k="Site" v={<a href={p.siteUrl} target="_blank" rel="noreferrer" className="hover:underline">{p.siteUrl.replace("https://", "")}</a>} />}
          {p.vercelProject && <KV k="Projeto na Vercel" v={p.vercelProject} mono />}
          {p.codePath && <KV k="Pasta do código" v={p.codePath} mono />}
          <KV k="Última em produção" v={lastProd ? `${ago(lastProd.createdAt)}${lastProd.actor ? ` · ${lastProd.actor}` : ""}` : "—"} />
        </Panel>
      </div>
      <div className="grid content-start gap-3 xl:col-span-5">
        {required.length > 0 && (
          <Panel eyebrow="Prontidão" title={`${required.filter((r) => inProd(r.key)).length} de ${required.length} variáveis em produção`}>
            <ul className="grid gap-1.5">
              {required.map((r) => (
                <li key={r.key} className="flex items-start gap-2.5 border-b border-line py-1.5 text-[12.5px] last:border-0">
                  <span aria-hidden className={cx("mt-[5px] h-2 w-2 shrink-0 rounded-full", inProd(r.key) ? "bg-active" : "border border-line-strong")} />
                  <span className="min-w-0">
                    <span className="mono block text-[11.5px] text-fg">{r.key}</span>
                    <span className="block text-fg-3">{r.why}</span>
                  </span>
                  <span className="ml-auto shrink-0 text-[11px] text-fg-3">{inProd(r.key) ? "ok" : "falta"}</span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        <Panel eyebrow="Variáveis" title={`${env.length} na Vercel`} pad={false}>
          {env.length === 0 ? (
            <Empty title="Nenhuma variável lida.">Os valores nunca aparecem aqui, só os nomes e onde valem.</Empty>
          ) : (
            <>
              <ul className="divide-y divide-line">
                {[...env].sort((x, y) => x.key.localeCompare(y.key)).map((e) => (
                  <li key={`${e.key}-${e.target.join()}`} className="flex items-center justify-between gap-3 px-4 py-2 text-[12px]">
                    <span className="mono min-w-0 truncate text-fg">{e.key}</span>
                    <span className="flex shrink-0 gap-1">
                      {e.target.map((t) => (
                        <Chip key={t} tone={t === "production" ? "outline" : "neutral"}>{t === "production" ? "prod" : t === "preview" ? "prévia" : "dev"}</Chip>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="border-t border-line px-4 py-2.5 text-[11.5px] text-fg-3">Só nomes e ambientes. Valores ficam na Vercel e nunca passam pelo OS.</p>
            </>
          )}
        </Panel>
      </div>
    </div>
  );
}

function stateLabel(s: string) {
  const m: Record<string, string> = { READY: "pronto", ERROR: "erro", BUILDING: "montando", QUEUED: "na fila", CANCELED: "cancelado", INITIALIZING: "iniciando" };
  return m[s.toUpperCase()] ?? s.toLowerCase();
}

