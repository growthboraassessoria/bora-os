import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requirePerm } from "@/lib/auth";
import { dateTime, ago, num } from "@/lib/format";
import { Chip, Empty, Field, KV, PageHead, Panel, th, td, cx } from "@/components/ui";
import { athleteFile } from "@/lib/triathlon/admin";
import { maskEmail, maskPhone } from "@/lib/triathlon/metrics";
import { ANSWER_LABEL, CHANNEL_LABEL, PROFILE_LABEL, STAGE_LABEL } from "@/lib/triathlon/types";
import { supportConfigured } from "@/lib/triathlon/support";
import { TriError } from "../../parts";
import { LeadControls, PasswordLinkButton, PrepStartForm, SupportButton } from "../../forms";
import { NextActionForm, NoteForm, OwnerSelect, StatusSelect } from "../../crm";
import { listTeam } from "@/lib/triathlon/admin";
import { dueOf, shortDateTime, waLink } from "@/lib/triathlon/crm";
import { NOTE_LABEL, PIPELINE } from "@/lib/triathlon/types";
import { MessageCircle } from "lucide-react";

export const metadata = { title: "Triathlon · Ficha do atleta" };
const MOD: Record<string, string> = { swim: "Natação", bike: "Ciclismo", run: "Corrida", brick: "Brick", strength: "Força" };
const PURPOSE: Record<string, string> = { privacy_notice: "Aviso de privacidade", service_contact: "Contato da equipe", marketing: "Novidades e ofertas" };

export default async function FichaAtleta({ params }: { params: Promise<{ id: string }> }) {
  const a = await requirePerm("tri.leads.read");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  let f;
  try {
    f = await athleteFile(id);
  } catch (e) {
    return <TriError error={e} />;
  }
  if (!f) notFound();
  const pii = a.perms.has("tri.leads.pii");
  const canEdit = a.perms.has("tri.leads.manage");
  const canSupport = a.perms.has("tri.support") && supportConfigured();
  const phone = f.athlete.phone.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");
  const team = canEdit ? await listTeam().catch(() => []) : [];
  const wa = pii ? waLink(f.athlete.phone, f.athlete.fullName, a.member.full_name || a.member.email) : null;
  const due = dueOf({ nextActionAt: f.lead.nextActionAt });
  const status = PIPELINE.find((p) => p.id === f.lead.commercialStatus)?.label ?? f.lead.commercialStatus;

  return (
    <div className="p-4 md:p-6">
      <Link href="/triathlon/atletas" className="press mb-3 inline-flex min-h-10 items-center gap-1 text-[12px] text-fg-3 hover:text-fg md:min-h-0">
        <ChevronLeft size={14} /> Candidatos
      </Link>
      <PageHead
        eyebrow="Triathlon · Ficha do atleta"
        title={f.athlete.fullName || "Atleta"}
        desc={`Entrou ${ago(f.lead.createdAt)} · ${CHANNEL_LABEL[f.lead.channel ?? "direto"] ?? f.lead.channel ?? "Direto"}`}
        right={
          <>
            <Chip tone={f.lead.commercialStatus === "won" ? "signal" : f.lead.commercialStatus === "lost" ? "danger" : "neutral"}>{status}</Chip>
            <Chip tone="outline">{STAGE_LABEL[f.lead.stage] ?? f.lead.stage}</Chip>
            {f.lead.profile && <Chip tone="outline">{f.lead.profile} · {PROFILE_LABEL[f.lead.profile]}</Chip>}
          </>
        }
      />

      <div className="grid gap-3 xl:grid-cols-12">
        <div className="grid content-start gap-3 xl:col-span-7">
          <Panel eyebrow="Histórico" title={`Contatos e anotações (${f.notes.filter((n) => n.kind !== "sistema").length})`} pad={false}>
            {canEdit && <div className="border-b border-line p-4"><NoteForm leadId={f.lead.id} canEdit={canEdit} /></div>}
            {f.notes.length === 0 ? (
              <Empty title="Nenhum contato registrado ainda." />
            ) : (
              <ol className="max-h-[520px] divide-y divide-line overflow-auto">
                {f.notes.map((n) => (
                  <li key={n.id} className={cx("grid gap-1 px-4 py-2.5", n.kind === "sistema" && "bg-surface-2/40")}>
                    <span className="flex items-baseline justify-between gap-3 text-[11.5px]">
                      <span className={n.kind === "sistema" ? "text-fg-3" : "font-medium text-fg"}>{NOTE_LABEL[n.kind] ?? n.kind}{n.authorName ? <span className="font-normal text-fg-3"> · {n.authorName}</span> : null}</span>
                      <span className="mono shrink-0 text-[11px] text-fg-3">{dateTime(n.at)}</span>
                    </span>
                    <span className={cx("whitespace-pre-wrap text-[12.5px]", n.kind === "sistema" ? "text-fg-3" : "text-fg-2")}>{n.body}</span>
                  </li>
                ))}
              </ol>
            )}
          </Panel>

          <Panel eyebrow="Cadastro" title="Dados e contato">
            <KV k="Nome" v={f.athlete.fullName} />
            <KV k="E-mail" v={pii ? f.athlete.email : maskEmail(f.athlete.email)} mono />
            <KV k="WhatsApp" v={pii ? phone : maskPhone(f.athlete.phone)} mono />
            <KV k="Cidade" v={f.athlete.city ? `${f.athlete.city}${f.athlete.state ? ` · ${f.athlete.state}` : ""}` : (f.assessment?.answers.city ? `${f.assessment.answers.city} · ${f.assessment.answers.state ?? ""}` : "—")} />
            <KV k="BORA ID" v={f.athlete.boraIdMatch === "confirmed" ? "Confirmado" : f.athlete.boraIdMatch === "possible" ? "Possível" : "Não encontrado"} />
            <KV k="Cadastro" v={dateTime(f.athlete.createdAt)} />
            {!pii && <p className="mt-2 text-[11.5px] text-fg-3">E-mail e telefone mascarados: falta a permissão de dados pessoais.</p>}
          </Panel>

          <Panel eyebrow="Diagnóstico" title={f.assessment ? (f.assessment.status === "completed" ? `Concluído ${f.assessment.completedAt ? dateTime(f.assessment.completedAt) : ""}` : "Em andamento") : "Não fez o diagnóstico"}>
            {f.assessment ? (
              <div className="grid gap-x-6 sm:grid-cols-2">
                {Object.entries(ANSWER_LABEL).map(([k, map]) => (
                  <KV key={k} k={k} v={map[f.assessment!.answers[k]] ?? f.assessment!.answers[k] ?? "—"} />
                ))}
                {Object.entries(f.assessment.answers)
                  .filter(([k]) => !(k in ANSWER_LABEL) && !["fullName", "email", "phone"].includes(k))
                  .map(([k, v]) => <KV key={k} k={k} v={String(v)} />)}
              </div>
            ) : (
              <p className="text-fg-3">Cadastrado pela equipe ou ainda não respondeu o Meu Plano 113.</p>
            )}
            {Object.values(f.lead.flags).some(Boolean) && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {f.lead.flags.registeredWithoutCoach && <Chip tone="signal">Inscrito sem assessoria</Chip>}
                {f.lead.flags.beginner && <Chip>Iniciante</Chip>}
                {f.lead.flags.experienced && <Chip>Experiente</Chip>}
                {f.lead.flags.needsBike && <Chip tone="warning">Sem bicicleta</Chip>}
              </div>
            )}
          </Panel>

          <Panel eyebrow="Área do atleta" title={f.member?.lastLoginAt ? `Último acesso ${ago(f.member.lastLoginAt)}` : "Ainda não entrou na área"} pad={false}>
            <div className="grid gap-4 p-4">
              <PrepStartForm athleteId={f.athlete.id} value={f.member?.prepStartAt ?? null} canEdit={canEdit} />
              <p className="text-[12px] text-fg-3">Runy: {f.member?.runyStatus === "connected" ? "conectado" : "não conectado"} · {num(f.workouts.length)} treinos · {num(Math.round(f.workouts.reduce((t, w) => t + w.km, 0)))} km</p>
            </div>
            {f.workouts.length > 0 && (
              <div className="max-h-72 overflow-auto border-t border-line">
                <table className="w-full text-[12.5px]">
                  <thead><tr><th className={th}>Data</th><th className={th}>Modalidade</th><th className={cx(th, "text-right")}>km</th><th className={cx(th, "text-right")}>min</th><th className={th}>Origem</th></tr></thead>
                  <tbody>
                    {f.workouts.map((w, i) => (
                      <tr key={i}><td className={td}>{w.date.split("-").reverse().join("/")}</td><td className={td}>{MOD[w.modality] ?? w.modality}</td><td className={cx(td, "mono text-right")}>{w.km}</td><td className={cx(td, "mono text-right")}>{w.min}</td><td className={td}>{w.source === "runy" ? "Runy" : "Manual"}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <Panel eyebrow="Linha do tempo" title={`${f.events.length} eventos`} pad={false}>
            {f.events.length === 0 ? (
              <Empty title="Nenhum evento registrado." />
            ) : (
              <ul className="max-h-96 divide-y divide-line overflow-auto">
                {f.events.map((e, i) => (
                  <li key={i} className="flex items-baseline justify-between gap-3 px-4 py-2 text-[12.5px]">
                    <span className="min-w-0"><span className="mono text-fg">{e.name}</span>{e.path && <span className="ml-2 text-fg-3">{e.path}</span>}</span>
                    <span className="mono shrink-0 text-[11px] text-fg-3">{dateTime(e.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="grid content-start gap-3 xl:col-span-5">
          <Panel eyebrow="Acompanhamento" title={f.lead.nextActionAt ? `Próximo passo ${due === "overdue" ? "atrasado" : due === "today" ? "hoje" : shortDateTime(f.lead.nextActionAt)}` : "Sem próximo passo marcado"} right={wa ? <a href={wa} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-sm bg-signal px-3 text-[12px] font-medium text-signal-ink"><MessageCircle size={14} /> Chamar no WhatsApp</a> : undefined}>
            <div className="grid gap-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Situação">
                  <StatusSelect leadId={f.lead.id} value={f.lead.commercialStatus} canEdit={canEdit} />
                </Field>
                <Field label="Responsável">
                  <OwnerSelect leadId={f.lead.id} ownerId={f.lead.ownerId} ownerName={f.lead.ownerName} team={team} me={a.member.user_id} canEdit={canEdit} />
                </Field>
              </div>
              {f.lead.commercialStatus === "lost" && f.lead.lostReason && <KV k="Motivo da perda" v={f.lead.lostReason} />}
              <NextActionForm leadId={f.lead.id} at={f.lead.nextActionAt} what={f.lead.nextAction} canEdit={canEdit} />
              <div className="grid gap-x-6 sm:grid-cols-2">
                <KV k="Último contato" v={f.lead.lastTouchAt ? `${ago(f.lead.lastTouchAt)}` : "Nenhum"} />
                <KV k="Senha da área" v={f.hasPassword ? "Criada" : "Não criada"} />
              </div>
            </div>
          </Panel>

          {a.perms.has("tri.support") && (
            <Panel eyebrow="Suporte" title="Ver como o atleta">
              <p className="mb-3 text-[12.5px] leading-relaxed text-fg-2">
                Abre a área do atleta exatamente como ele vê (progresso, passaporte, benefícios e perfil), em modo só leitura e com aviso na tela. O link vale 2 minutos e fica na auditoria.
              </p>
              {canSupport ? <SupportButton athleteId={f.athlete.id} leadId={f.lead.id} /> : <p className="text-[12px] text-warning">Falta configurar TRI_SUPPORT_SECRET e TRI_PUBLIC_URL no OS e no site.</p>}
            </Panel>
          )}

          {a.perms.has("tri.leads.manage") && (
            <Panel eyebrow="Acesso" title="Senha da área do atleta">
              <p className="mb-3 text-[12.5px] leading-relaxed text-fg-2">
                O atleta esqueceu a senha ou ainda não criou? Gere o link e mande no WhatsApp dele. Ninguém da equipe vê a senha.
              </p>
              {supportConfigured() ? <PasswordLinkButton leadId={f.lead.id} /> : <p className="text-[12px] text-warning">Falta configurar TRI_SUPPORT_SECRET e TRI_PUBLIC_URL no OS e no site.</p>}
            </Panel>
          )}

          <Panel eyebrow="Comercial" title="Etapa no funil do site">
            <LeadControls leadId={f.lead.id} stage={f.lead.stage} commercialStatus={f.lead.commercialStatus} canEdit={canEdit} onlyStage />
            <div className="mt-3">
              <KV k="Cupom" v={f.lead.coupon ?? "—"} mono />
              <KV k="Receita" v={f.lead.revenue ? f.lead.revenue.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "—"} />
            </div>
          </Panel>

          <Panel eyebrow="Origem" title="De onde veio">
            <KV k="Canal" v={CHANNEL_LABEL[f.lead.channel ?? "direto"] ?? f.lead.channel ?? "Direto"} />
            <KV k="Pelo treinador" v={f.lead.viaCoach ? "Sim" : "Não"} />
            {Object.entries(f.lead.utm).map(([k, v]) => (v ? <KV key={k} k={`utm_${k}`} v={v} mono /> : null))}
            {f.lead.landingPage && <KV k="Página de entrada" v={f.lead.landingPage} mono />}
            {f.lead.referrer && <KV k="Referência" v={f.lead.referrer} mono />}
          </Panel>

          <Panel eyebrow="Consentimentos" title="LGPD">
            {f.consents.length === 0 ? (
              <p className="text-fg-3">Nenhum consentimento registrado.</p>
            ) : (
              f.consents.map((c, i) => <KV key={i} k={PURPOSE[c.purpose] ?? c.purpose} v={`${c.granted ? "Sim" : "Não"} · ${c.source} · ${dateTime(c.at)}`} />)
            )}
          </Panel>

          <Panel eyebrow="Pedidos de contato" title={`${f.contacts.length}`}>
            {f.contacts.length === 0 ? <p className="text-fg-3">Nenhum.</p> : f.contacts.map((c, i) => <KV key={i} k={dateTime(c.at)} v={c.reason} />)}
          </Panel>

          <Panel eyebrow="Benefícios" title={`${f.redemptions.length} resgates`}>
            {f.redemptions.length === 0 ? <p className="text-fg-3">Nenhum resgate.</p> : f.redemptions.map((r) => <KV key={r.id} k={r.benefit} v={`${r.status}${r.code ? ` · ${r.code}` : ""} · ${dateTime(r.at)}`} />)}
          </Panel>
        </div>
      </div>
    </div>
  );
}
