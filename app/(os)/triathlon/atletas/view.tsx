import Link from "next/link";
import { MessageCircle, SlidersHorizontal, Search, AlertTriangle, CalendarClock, ArrowRight } from "lucide-react";
import { num, ago, pct } from "@/lib/format";
import { PageHead, Chip, Empty, LinkButton, th, td, cx } from "@/components/ui";
import { maskEmail, maskPhone } from "@/lib/triathlon/metrics";
import { dueOf, OPEN, shortDateTime, untouched, waLink, type Due } from "@/lib/triathlon/crm";
import { CHANNEL_LABEL, NOTE_LABEL, PIPELINE, PROFILE_LABEL, STAGES, STAGE_LABEL, STUDENT, type TAthlete } from "@/lib/triathlon/types";
import { ModeChip } from "../parts";
import { AssumeButton, StatusSelect } from "../crm";

export type SP = Record<string, string | undefined>;

const QUEUES = {
  minha: "Minha fila",
  hoje: "Atrasados e hoje",
  novos: "Novos sem contato",
  sem_dono: "Sem responsável",
  inscrito_sem_assessoria: "Inscritos s/ assessoria",
  gabriel: "Pelo Gabriel",
  iniciante: "Iniciantes",
  sem_bike: "Sem bicicleta",
  alunos: "Alunos",
} as const;
const SORTS = { proximo: "Próximo passo", recentes: "Mais recentes", antigos: "Mais antigos", parados: "Mais tempo sem contato" } as const;
const ADV = ["situacao", "dono", "etapa", "perfil", "canal"] as const;

/** Sem contato há mais que isto = alerta (primeiro contato rápido converte mais). */
const SLA_H = 24;

function href(sp: SP, patch: SP) {
  const n = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...sp, ...patch })) if (v) n.set(k, v);
  const s = n.toString();
  return s ? `?${s}` : "?";
}
const hoursSince = (iso: string, now: Date) => (now.getTime() - new Date(iso).getTime()) / 3_600_000;
function waitLabel(h: number) {
  if (h < 1) return "menos de 1 h";
  if (h < 48) return `${Math.floor(h)} h`;
  return `${Math.floor(h / 24)} dias`;
}

const DUE_CLS: Record<Due, string> = { overdue: "text-danger", today: "text-warning", upcoming: "text-fg-2", none: "text-fg-3" };

function NextStep({ x, now }: { x: TAthlete; now: Date }) {
  const d = dueOf(x, now);
  if (d === "none") return <span className="text-[11.5px] text-fg-3">Sem próximo passo</span>;
  return (
    <span className={cx("flex min-w-0 items-start gap-1.5 text-[11.5px]", DUE_CLS[d])}>
      <CalendarClock size={12} className="mt-0.5 shrink-0" />
      <span className="min-w-0">
        <span className="mono">{d === "overdue" ? "Atrasado · " : d === "today" ? "Hoje · " : ""}{shortDateTime(x.nextActionAt!)}</span>
        {x.nextAction && <span className="block truncate text-fg-2">{x.nextAction}</span>}
      </span>
    </span>
  );
}

function Kpi({ label, value, hint, tone, to }: { label: string; value: string; hint: string; tone?: "alert" | "warn" | "signal"; to?: string }) {
  const body = (
    <div className={cx("h-full rounded-md border bg-surface px-3 py-2.5 transition-colors", to && "hover:border-fg-3", tone === "alert" ? "border-danger/50" : tone === "warn" ? "border-warning/50" : "border-line")}>
      <p className="eyebrow truncate">{label}</p>
      <p className={cx("mono mt-1 text-[22px] leading-none", tone === "alert" ? "text-danger" : tone === "warn" ? "text-warning" : tone === "signal" ? "text-signal" : "text-fg")}>{value}</p>
      <p className="mt-1 truncate text-[11px] text-fg-3">{hint}</p>
    </div>
  );
  return to ? <Link href={to} className="block">{body}</Link> : body;
}

/** Parte visual (sem acesso a dados), separada para dar para conferir com dados de exemplo. */
export function CandidatosView({ all, mode, sp, me, myName, pii, canEdit, now = new Date() }: { all: TAthlete[]; mode: "supabase" | "local"; sp: SP; me: string; myName: string; pii: boolean; canEdit: boolean; now?: Date }) {
  const view = sp.v === "lista" ? "lista" : "funil";


  // ── Números do topo (sobre todos os candidatos)
  const open = all.filter((x) => OPEN.has(x.commercialStatus));
  const fresh = all.filter(untouched);
  const k = {
    novos: fresh.length,
    novosSla: fresh.filter((x) => hoursSince(x.createdAt, now) > SLA_H).length,
    hoje: open.filter((x) => dueOf(x, now) === "today").length,
    atrasados: open.filter((x) => dueOf(x, now) === "overdue").length,
    semDono: open.filter((x) => !x.ownerId).length,
    negociacao: all.filter((x) => x.commercialStatus === "in_contact" || x.commercialStatus === "proposal_sent").length,
    alunos: all.filter((x) => x.commercialStatus === "won" || STUDENT.has(x.stage)).length,
    perdidos: all.filter((x) => x.commercialStatus === "lost").length,
  };
  const conv = all.length ? k.alunos / all.length : 0;

  // ── Filtros
  const q = (sp.q ?? "").trim().toLowerCase();
  let rows = all
    .filter((x) => !sp.situacao || x.commercialStatus === sp.situacao)
    .filter((x) => !sp.dono || (sp.dono === "nenhum" ? !x.ownerId : x.ownerId === sp.dono))
    .filter((x) => !sp.etapa || x.stage === sp.etapa)
    .filter((x) => !sp.perfil || x.profile === sp.perfil)
    .filter((x) => !sp.canal || x.channel === sp.canal)
    .filter((x) => {
      switch (sp.fila) {
        case "minha": return x.ownerId === me && OPEN.has(x.commercialStatus);
        case "hoje": return OPEN.has(x.commercialStatus) && (dueOf(x, now) === "today" || dueOf(x, now) === "overdue");
        case "novos": return untouched(x);
        case "sem_dono": return !x.ownerId && OPEN.has(x.commercialStatus);
        case "inscrito_sem_assessoria": return x.registeredWithoutCoach;
        case "gabriel": return x.viaCoach;
        case "iniciante": return x.beginner;
        case "sem_bike": return x.needsBike;
        case "alunos": return x.commercialStatus === "won" || STUDENT.has(x.stage);
        default: return true;
      }
    })
    .filter((x) => !q || `${x.name} ${pii ? `${x.email} ${x.phone}` : ""} ${x.city ?? ""} ${x.coupon ?? ""} ${x.ownerName ?? ""}`.toLowerCase().includes(q));
  const sort: keyof typeof SORTS = sp.ordem && sp.ordem in SORTS ? (sp.ordem as keyof typeof SORTS) : view === "funil" ? "proximo" : "recentes";
  rows = [...rows].sort((x, y) => {
    switch (sort) {
      case "proximo": return (x.nextActionAt ?? "9999").localeCompare(y.nextActionAt ?? "9999") || x.createdAt.localeCompare(y.createdAt);
      case "antigos": return x.createdAt.localeCompare(y.createdAt);
      case "parados": return (x.lastTouchAt ?? x.createdAt).localeCompare(y.lastTouchAt ?? y.createdAt);
      default: return y.createdAt.localeCompare(x.createdAt);
    }
  });
  const channels = [...new Set(all.map((x) => x.channel))];
  const owners = [...new Map(all.filter((x) => x.ownerId).map((x) => [x.ownerId!, x.ownerName ?? "—"])).entries()];
  const advActive = ADV.filter((key) => sp[key]).length;
  const anyFilter = !!(q || sp.fila || advActive);
  const sel = "h-8 w-full rounded-sm border border-line-strong bg-surface px-2 text-[12.5px]";

  return (
    <div className="p-4 md:p-6">
      <PageHead
        eyebrow="Triathlon"
        title="Candidatos"
        desc={`${anyFilter ? `${num(rows.length)} de ` : ""}${num(all.length)} ${all.length === 1 ? "pessoa entrou" : "pessoas entraram"} pelo Meu Plano 113.${pii ? "" : " Contato mascarado: falta a permissão de dados pessoais."}`}
        right={
          <>
            <ModeChip mode={mode} />
            <LinkButton href="/triathlon/atletas/exportar" prefetch={false}>Exportar CSV</LinkButton>
            {canEdit && <LinkButton href="/triathlon/atletas/novo" variant="primary">Cadastrar atleta</LinkButton>}
          </>
        }
      />

      {/* Números: o que pede ação primeiro */}
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
        <Kpi label="Novos sem contato" value={num(k.novos)} hint={k.novosSla ? `${num(k.novosSla)} esperando há +${SLA_H} h` : "Todos dentro de 24 h"} tone={k.novosSla ? "alert" : k.novos ? "signal" : undefined} to={href({ v: view }, { fila: "novos" })} />
        <Kpi label="Atrasados" value={num(k.atrasados)} hint="Próximo passo vencido" tone={k.atrasados ? "alert" : undefined} to={href({ v: view }, { fila: "hoje" })} />
        <Kpi label="Para hoje" value={num(k.hoje)} hint="Próximo passo hoje" tone={k.hoje ? "warn" : undefined} to={href({ v: view }, { fila: "hoje" })} />
        <Kpi label="Sem responsável" value={num(k.semDono)} hint="Em aberto, sem dono" tone={k.semDono ? "warn" : undefined} to={href({ v: view }, { fila: "sem_dono" })} />
        <Kpi label="Em negociação" value={num(k.negociacao)} hint="Em contato ou proposta" to={href({ v: view }, { situacao: "in_contact" })} />
        <Kpi label="Fecharam" value={num(k.alunos)} hint={`${num(k.perdidos)} perdidos`} to={href({ v: view }, { fila: "alunos" })} />
        <Kpi label="Conversão" value={pct(conv * 100)} hint={`${num(k.alunos)} de ${num(all.length)} candidatos`} />
      </div>

      {/* Barra: visão, busca, ordem e filtros avançados */}
      <form action="" className="mb-2 flex flex-wrap items-center gap-2">
        <div className="inline-flex overflow-hidden rounded-sm border border-line-strong" role="tablist" aria-label="Visão">
          {(["funil", "lista"] as const).map((v) => (
            <Link key={v} role="tab" aria-selected={view === v} href={href(sp, { v, ordem: undefined })} className={cx("h-8 px-3 text-[12px] leading-8", view === v ? "bg-signal font-medium text-signal-ink" : "text-fg-2 hover:text-fg")}>
              {v === "funil" ? "Funil" : "Lista"}
            </Link>
          ))}
        </div>
        <input type="hidden" name="v" value={view} />
        {sp.fila && <input type="hidden" name="fila" value={sp.fila} />}
        <label className="relative min-w-[200px] flex-1 sm:max-w-[320px]">
          <Search size={13} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-fg-3" />
          <span className="sr-only">Buscar</span>
          <input name="q" defaultValue={sp.q} placeholder="Nome, contato, cidade, cupom…" className="h-8 w-full rounded-sm border border-line-strong bg-surface pl-7 pr-2 text-[12.5px]" />
        </label>
        <select name="ordem" defaultValue={sort} aria-label="Ordenar" className="h-8 rounded-sm border border-line-strong bg-surface px-2 text-[12.5px]">
          {Object.entries(SORTS).map(([key, v]) => <option key={key} value={key}>Ordenar: {v}</option>)}
        </select>
        <details className="group open:basis-full" open={advActive > 0}>
          <summary className="flex h-8 w-fit cursor-pointer list-none items-center gap-1.5 rounded-sm border border-line-strong px-2.5 text-[12px] text-fg-2 hover:text-fg [&::-webkit-details-marker]:hidden">
            <SlidersHorizontal size={13} /> Filtros{advActive ? <span className="mono rounded-xs bg-signal px-1 text-[10px] text-signal-ink">{advActive}</span> : null}
          </summary>
          <div className="mt-2 grid w-full gap-2 sm:grid-cols-5">
            <select name="situacao" defaultValue={sp.situacao ?? ""} className={sel} aria-label="Situação">
              <option value="">Todas as situações</option>
              {PIPELINE.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
            <select name="dono" defaultValue={sp.dono ?? ""} className={sel} aria-label="Responsável">
              <option value="">Todos os responsáveis</option>
              <option value="nenhum">Sem responsável</option>
              {owners.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
            </select>
            <select name="etapa" defaultValue={sp.etapa ?? ""} className={sel} aria-label="Etapa">
              <option value="">Todas as etapas</option>
              {STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
            <select name="perfil" defaultValue={sp.perfil ?? ""} className={sel} aria-label="Perfil">
              <option value="">Todos os perfis</option>
              {Object.entries(PROFILE_LABEL).map(([key, v]) => <option key={key} value={key}>{key} · {v}</option>)}
            </select>
            <select name="canal" defaultValue={sp.canal ?? ""} className={sel} aria-label="Canal">
              <option value="">Todos os canais</option>
              {channels.map((c) => <option key={c} value={c}>{CHANNEL_LABEL[c] ?? c}</option>)}
            </select>
          </div>
        </details>
        <button className="h-8 rounded-sm bg-signal px-3 text-[12px] font-medium text-signal-ink">Aplicar</button>
        {anyFilter && <Link href={href({}, { v: view })} className="text-[12px] text-fg-3 underline-offset-2 hover:text-fg hover:underline">Limpar tudo</Link>}
      </form>

      {/* Filas rápidas */}
      <div className="-mx-4 mb-4 flex gap-1.5 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
        {Object.entries(QUEUES).map(([key, v]) => (
          <Link key={key} href={href(sp, { fila: sp.fila === key ? undefined : key })} className={cx("shrink-0 rounded-full border px-2.5 py-1 text-[11.5px]", sp.fila === key ? "border-signal bg-signal font-medium text-signal-ink" : "border-line-strong text-fg-2 hover:text-fg")}>
            {v}
          </Link>
        ))}
      </div>

      {rows.length === 0 ? (
        <div className="rounded-md border border-line bg-surface"><Empty title="Nenhum candidato com esses filtros." /></div>
      ) : view === "funil" ? (
        <div className="@container">
          {/* Cabe nas 6 colunas quando a área tem espaço; senão rola de lado com colunas de 260 px */}
          <div className="-mx-4 overflow-x-auto px-4 pb-2 md:-mx-6 md:px-6 @[1080px]:mx-0 @[1080px]:overflow-visible @[1080px]:px-0">
          <div className="grid auto-cols-[260px] grid-flow-col gap-2 @[1080px]:auto-cols-auto @[1080px]:grid-flow-row @[1080px]:grid-cols-[repeat(6,minmax(0,1fr))]">
            {PIPELINE.map((col) => {
              const items = rows.filter((x) => x.commercialStatus === col.id);
              const closed = col.id === "won" || col.id === "lost";
              return (
                <section key={col.id} aria-label={col.label} className="flex min-w-0 flex-col rounded-md border border-line bg-surface/60">
                  <header className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 text-[12.5px] font-medium text-fg">
                        <span className={cx("h-1.5 w-1.5 rounded-full", col.id === "new" ? "bg-signal" : col.id === "won" ? "bg-signal" : col.id === "lost" ? "bg-danger" : "bg-fg-3")} />
                        {col.label}
                      </span>
                      <span className="block truncate text-[11px] text-fg-3">{col.hint}</span>
                    </span>
                    <span className={cx("mono rounded-xs px-1.5 text-[11px]", items.length ? "bg-surface-3 text-fg" : "text-fg-3")}>{items.length}</span>
                  </header>
                  <ul className="grid content-start gap-2 p-2">
                    {items.length === 0 && <li className="rounded-sm border border-dashed border-line px-3 py-4 text-center text-[11.5px] text-fg-3">Ninguém aqui</li>}
                    {items.map((x) => {
                      const wa = pii ? waLink(x.phone, x.name, myName) : null;
                      const due = dueOf(x, now);
                      const waitH = hoursSince(x.lastTouchAt ?? x.createdAt, now);
                      const waiting = untouched(x);
                      const late = waiting && waitH > SLA_H;
                      return (
                        <li key={x.leadId} className={cx("min-w-0 overflow-hidden rounded-sm border bg-surface", due === "overdue" || late ? "border-danger/60" : due === "today" ? "border-warning/60" : "border-line", closed && "opacity-80")}>
                          <div className="grid gap-2 p-3">
                            <div className="flex min-w-0 items-start justify-between gap-2">
                              <Link href={`/triathlon/atletas/${x.leadId}`} className="min-w-0 text-[13px] font-medium leading-snug text-fg hover:underline">
                                {x.name || "—"}
                              </Link>
                              {x.profile && <Chip tone={x.profile === "A" ? "signal" : "outline"} className="shrink-0">{x.profile}</Chip>}
                            </div>
                            <p className="truncate text-[11px] text-fg-3" title={x.profile ? PROFILE_LABEL[x.profile] : undefined}>
                              {[x.profile ? PROFILE_LABEL[x.profile] : null, x.city, CHANNEL_LABEL[x.channel] ?? x.channel].filter(Boolean).join(" · ")}
                            </p>
                            {waiting ? (
                              <p className={cx("flex items-center gap-1.5 text-[11.5px]", late ? "text-danger" : "text-fg-2")}>
                                {late && <AlertTriangle size={12} className="shrink-0" />}
                                Aguardando 1º contato há {waitLabel(waitH)}
                              </p>
                            ) : (
                              <NextStep x={x} now={now} />
                            )}
                            {x.lastNote && (
                              <p className="line-clamp-2 text-[11.5px] text-fg-2">
                                <span className="text-fg-3">{NOTE_LABEL[x.lastNote.kind] ?? x.lastNote.kind} · {ago(x.lastNote.at)}:</span> {x.lastNote.body}
                              </p>
                            )}
                            {(x.registeredWithoutCoach || x.needsBike || x.beginner || !x.hasPassword) && (
                              <div className="flex flex-wrap gap-1">
                                {x.registeredWithoutCoach && <span className="mono rounded-xs bg-signal px-1.5 py-0.5 text-[10px] uppercase leading-tight tracking-[0.06em] text-signal-ink">inscrito sem assessoria</span>}
                                {x.beginner && <Chip tone="outline">iniciante</Chip>}
                                {x.needsBike && <Chip tone="warning">sem bike</Chip>}
                                {!x.hasPassword && <Chip tone="outline">sem senha</Chip>}
                              </div>
                            )}
                          </div>
                          <div className="flex min-w-0 items-center gap-1.5 border-t border-line bg-surface-2/50 px-3 py-2">
                            {x.ownerName || !canEdit || closed ? (
                              <span className={cx("min-w-0 flex-1 truncate text-[11px]", x.ownerName ? "text-fg-2" : "text-fg-3")} title={x.ownerName ?? undefined}>{x.ownerName ?? "Sem responsável"}</span>
                            ) : (
                              <span className="min-w-0 flex-1"><AssumeButton leadId={x.leadId} /></span>
                            )}
                            {wa && (
                              <a href={wa} target="_blank" rel="noreferrer" title="Chamar no WhatsApp" aria-label={`WhatsApp de ${x.name}`} className="grid h-7 w-7 shrink-0 place-items-center rounded-sm border border-line-strong text-fg-2 hover:border-fg-3 hover:text-fg">
                                <MessageCircle size={13} />
                              </a>
                            )}
                            <Link href={`/triathlon/atletas/${x.leadId}`} title="Abrir ficha e registrar contato" aria-label={`Ficha de ${x.name}`} className="grid h-7 w-7 shrink-0 place-items-center rounded-sm border border-line-strong text-fg-2 hover:border-fg-3 hover:text-fg">
                              <ArrowRight size={13} />
                            </Link>
                          </div>
                          {canEdit && (
                            <div className="border-t border-line px-3 py-2">
                              <StatusSelect leadId={x.leadId} value={x.commercialStatus} canEdit compact />
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-md border border-line bg-surface">
          <table className="w-full text-[12.5px]">
            <thead>
              <tr>
                <th className={th}>Candidato</th>
                <th className={th}>Contato</th>
                <th className={th}>Situação</th>
                <th className={th}>Responsável</th>
                <th className={th}>Próximo passo</th>
                <th className={th}>Último contato</th>
                <th className={th}>Acesso</th>
                <th className={th}>Entrou</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((x) => {
                const wa = pii ? waLink(x.phone, x.name, myName) : null;
                const waiting = untouched(x);
                const waitH = hoursSince(x.createdAt, now);
                return (
                  <tr key={x.leadId} className="align-top hover:bg-surface-2/40">
                    <td className={td}>
                      <span className="flex items-center gap-1.5">
                        {x.profile && <Chip tone={x.profile === "A" ? "signal" : "outline"}>{x.profile}</Chip>}
                        <Link href={`/triathlon/atletas/${x.leadId}`} className="font-medium hover:underline">{x.name || "—"}</Link>
                      </span>
                      <div className="mt-0.5 text-[11px] text-fg-3">{[x.profile ? PROFILE_LABEL[x.profile] : null, x.city, STAGE_LABEL[x.stage] ?? x.stage].filter(Boolean).join(" · ")}</div>
                    </td>
                    <td className={cx(td, "text-[11.5px]")}>
                      <div className="mono">{pii ? x.email : maskEmail(x.email)}</div>
                      <div className="mono flex items-center gap-2 text-fg-3">
                        {pii ? x.phone : maskPhone(x.phone)}
                        {wa && <a href={wa} target="_blank" rel="noreferrer" className="text-fg-2 hover:text-fg" aria-label={`WhatsApp de ${x.name}`}><MessageCircle size={13} /></a>}
                      </div>
                    </td>
                    <td className={cx(td, "min-w-[180px]")}>
                      {canEdit ? <StatusSelect leadId={x.leadId} value={x.commercialStatus} canEdit compact /> : PIPELINE.find((p) => p.id === x.commercialStatus)?.label}
                      {x.commercialStatus === "lost" && x.lostReason && <div className="mt-1 text-[11px] text-fg-3">{x.lostReason}</div>}
                    </td>
                    <td className={td}>
                      {x.ownerName ? <span className="text-fg-2">{x.ownerName}</span> : canEdit && OPEN.has(x.commercialStatus) ? <AssumeButton leadId={x.leadId} /> : <span className="text-fg-3">—</span>}
                    </td>
                    <td className={cx(td, "max-w-[240px]")}>
                      {waiting ? <span className={cx("text-[11.5px]", waitH > SLA_H ? "text-danger" : "text-fg-2")}>1º contato pendente · {waitLabel(waitH)}</span> : <NextStep x={x} now={now} />}
                    </td>
                    <td className={cx(td, "max-w-[240px] whitespace-normal text-[12px]")}>
                      {x.lastNote ? <><span className="text-fg-3">{NOTE_LABEL[x.lastNote.kind]} {ago(x.lastNote.at)}:</span> <span className="line-clamp-2 text-fg-2">{x.lastNote.body}</span></> : <span className="text-fg-3">Nenhum</span>}
                    </td>
                    <td className={td}>
                      <span className="flex flex-wrap items-center gap-1">
                        {x.hasPassword ? <Chip tone="outline">senha ok</Chip> : <Chip tone="warning">sem senha</Chip>}
                        {x.lastLoginAt && <span className="text-[11px] text-fg-3">entrou {ago(x.lastLoginAt)}</span>}
                      </span>
                    </td>
                    <td className={cx(td, "text-fg-3")}>{ago(x.createdAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
