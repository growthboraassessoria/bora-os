"use client";
// Formulários do módulo Triathlon: cadastro pela equipe, ficha (estágio, situação, início da preparação, modo suporte),
// benefícios, resgates e WhatsApp do time de vendas.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eye, Plus } from "lucide-react";
import { Button, Field, Panel, inputCls, cx } from "@/components/ui";
import { useStepUp } from "@/components/useStepUp";
import { STAGES, COMMERCIAL_LABEL } from "@/lib/triathlon/types";
import type { BenefitFull } from "@/lib/triathlon/admin";
import { createAthleteAction, passwordLinkAction, saveBenefitAction, saveBuyAction, saveGroupAction, saveSalesWhatsappAction, setPrepStartAction, setRedemptionAction, supportLinkAction, updateLeadAction } from "./actions";

const CATS: [string, string][] = [["vestuario", "Roupas"], ["equipamentos", "Equipamentos"], ["bike", "Bike"], ["lojas", "Lojas"], ["saude", "Saúde"], ["nutricao", "Nutrição"], ["provas", "Provas"], ["outros", "Outros"]];

function Msg({ m }: { m: { ok: boolean; text: string } | null }) {
  if (!m) return null;
  return <span className={cx("text-[12px]", m.ok ? "text-fg-2" : "text-danger")}>{m.text}</span>;
}

// ── Cadastro pela equipe ─────────────────────────────────────────────────────
export function NewAthleteForm() {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        start(async () => {
          const r = await createAthleteAction({
            fullName: String(f.get("fullName") ?? ""),
            email: String(f.get("email") ?? ""),
            phone: String(f.get("phone") ?? ""),
            city: String(f.get("city") ?? ""),
            state: String(f.get("state") ?? ""),
            stage: String(f.get("stage") ?? "lead_registered") as never,
            coupon: String(f.get("coupon") ?? ""),
            marketing: f.get("marketing") === "on",
            authorized: (f.get("authorized") === "on") as true,
          });
          if (!r.ok) return setMsg({ ok: false, text: r.error });
          router.push(`/triathlon/atletas/${r.data!.leadId}`);
        });
      }}
    >
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Nome completo"><input name="fullName" required minLength={5} maxLength={120} className={inputCls} autoComplete="off" /></Field>
        <Field label="E-mail" hint="É o e-mail que o atleta usa para entrar na área dele."><input name="email" type="email" required maxLength={160} className={inputCls} autoComplete="off" /></Field>
        <Field label="WhatsApp" hint="Com DDD, só números."><input name="phone" inputMode="tel" required className={inputCls} autoComplete="off" /></Field>
        <div className="grid grid-cols-[1fr_90px] gap-3">
          <Field label="Cidade"><input name="city" maxLength={80} className={inputCls} /></Field>
          <Field label="UF"><input name="state" maxLength={2} className={cx(inputCls, "uppercase")} /></Field>
        </div>
        <Field label="Etapa">
          <select name="stage" defaultValue="evaluation_requested" className={inputCls}>
            {STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </Field>
        <Field label="Cupom" hint="Opcional. Ex.: o cupom do treinador."><input name="coupon" maxLength={24} className={cx(inputCls, "mono uppercase")} /></Field>
      </div>
      <label className="flex items-start gap-2.5 text-[13px] text-fg">
        <input type="checkbox" name="authorized" required className="mt-0.5" />
        O atleta autorizou o cadastro e o contato da equipe (vale como aceite do aviso de privacidade, registrado com data e origem “BORA OS”).
      </label>
      <label className="flex items-start gap-2.5 text-[13px] text-fg-2">
        <input type="checkbox" name="marketing" className="mt-0.5" />
        Ele também aceita receber novidades e ofertas.
      </label>
      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <Button variant="primary" disabled={busy}>{busy ? "Cadastrando…" : "Cadastrar atleta"}</Button>
        <Msg m={msg} />
      </div>
    </form>
  );
}

// ── Ficha: estágio e situação comercial ──────────────────────────────────────
export function LeadControls({ leadId, stage, commercialStatus, canEdit, onlyStage = false }: { leadId: string; stage: string; commercialStatus: string; canEdit: boolean; onlyStage?: boolean }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const save = (patch: { stage?: string; commercialStatus?: string }) =>
    start(async () => {
      const r = await updateLeadAction(leadId, patch);
      setMsg(r.ok ? { ok: true, text: "Salvo." } : { ok: false, text: r.error });
      if (r.ok) router.refresh();
    });
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Etapa no funil">
        <select defaultValue={stage} disabled={!canEdit || busy} onChange={(e) => save({ stage: e.target.value })} className={inputCls}>
          {STAGES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </Field>
      {!onlyStage && <Field label="Situação comercial">
        <select defaultValue={commercialStatus} disabled={!canEdit || busy} onChange={(e) => save({ commercialStatus: e.target.value })} className={inputCls}>
          {Object.entries(COMMERCIAL_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Field>}
      <div className="sm:col-span-2"><Msg m={msg} /></div>
    </div>
  );
}

export function PrepStartForm({ athleteId, value, canEdit }: { athleteId: string; value: string | null; canEdit: boolean }) {
  const [v, setV] = useState(value ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await setPrepStartAction(athleteId, v || null);
          setMsg(r.ok ? { ok: true, text: "Salvo." } : { ok: false, text: r.error });
          if (r.ok) router.refresh();
        });
      }}
    >
      <Field label="Início da preparação" hint="Libera o selo 02 do passaporte e a fase no progresso.">
        <input type="date" value={v} disabled={!canEdit} onChange={(e) => setV(e.target.value)} className={cx(inputCls, "md:w-44")} />
      </Field>
      {canEdit && <Button disabled={busy}>Salvar</Button>}
      <Msg m={msg} />
    </form>
  );
}

// ── Modo suporte ─────────────────────────────────────────────────────────────
export function SupportButton({ athleteId, leadId }: { athleteId: string; leadId: string }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const stepUp = useStepUp();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        variant="primary"
        disabled={busy}
        onClick={() =>
          start(async () => {
            const r = await supportLinkAction(athleteId, leadId);
            if (stepUp(r)) return;
            if (!r.ok) return setMsg(r.error);
            setMsg(null);
            window.open(r.data!.url, "_blank", "noopener");
          })
        }
      >
        <Eye size={14} /> {busy ? "Abrindo…" : "Ver a área como o atleta"}
      </Button>
      {msg && <span className="text-[12px] text-danger">{msg}</span>}
    </div>
  );
}

// ── Benefícios ───────────────────────────────────────────────────────────────
type BenefitDraft = Omit<BenefitFull, "id" | "slug" | "example">;
const EMPTY: BenefitDraft = { title: "", partner: "", category: "lojas", description: "", howToUse: "", offerLabel: "", link: "", codeMode: "none", sharedCode: "", stock: null, limitPerPerson: 1, eligibility: "students", active: true };

export function BenefitsManager({ benefits, canEdit }: { benefits: BenefitFull[]; canEdit: boolean }) {
  const [editing, setEditing] = useState<string | "new" | null>(null);
  return (
    <div className="grid gap-3">
      {canEdit && editing !== "new" && (
        <div>
          <Button variant="primary" onClick={() => setEditing("new")}><Plus size={14} /> Novo benefício</Button>
        </div>
      )}
      {editing === "new" && <BenefitForm draft={EMPTY} id={null} onDone={() => setEditing(null)} />}
      <ul className="divide-y divide-line rounded-md border border-line">
        {benefits.map((b) => (
          <li key={b.id} className="px-4 py-3">
            {editing === b.id ? (
              <BenefitForm draft={{ ...b, link: b.link ?? "", sharedCode: b.sharedCode ?? "" }} id={b.id} onDone={() => setEditing(null)} />
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-fg">
                    {b.title} <span className="font-normal text-fg-3">· {b.partner}</span>
                  </p>
                  <p className="text-[12px] text-fg-3">
                    {b.offerLabel} · {b.eligibility === "students" ? "só alunos" : "todos"} · {b.stock == null ? "sem limite de estoque" : `${b.stock} no estoque`} · {b.active ? "ativo" : "pausado"}
                    {b.example ? " · exemplo" : ""}
                  </p>
                </div>
                {canEdit && <Button variant="ghost" onClick={() => setEditing(b.id)}>Editar</Button>}
              </div>
            )}
          </li>
        ))}
        {benefits.length === 0 && <li className="px-4 py-6 text-center text-fg-3">Nenhum benefício cadastrado.</li>}
      </ul>
    </div>
  );
}

function BenefitForm({ draft, id, onDone }: { draft: BenefitDraft; id: string | null; onDone: () => void }) {
  const [b, setB] = useState<BenefitDraft>(draft);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const set = <K extends keyof BenefitDraft>(k: K, v: BenefitDraft[K]) => setB((x) => ({ ...x, [k]: v }));
  return (
    <form
      className="grid gap-3 rounded-sm border border-line-strong bg-surface-2 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveBenefitAction({ ...b, category: b.category as never, link: b.link ?? "", sharedCode: b.sharedCode ?? "" }, id);
          if (!r.ok) return setMsg({ ok: false, text: r.error });
          router.refresh();
          onDone();
        });
      }}
    >
      <div className="grid gap-3 md:grid-cols-3">
        <Field label="Título"><input value={b.title} onChange={(e) => set("title", e.target.value)} required className={inputCls} /></Field>
        <Field label="Parceiro"><input value={b.partner} onChange={(e) => set("partner", e.target.value)} required className={inputCls} /></Field>
        <Field label="Categoria">
          <select value={b.category} onChange={(e) => set("category", e.target.value)} className={inputCls}>{CATS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </Field>
        <Field label="Oferta (curta)" hint="Ex.: 20% off"><input value={b.offerLabel} onChange={(e) => set("offerLabel", e.target.value)} required className={inputCls} /></Field>
        <Field label="Link (https)"><input value={b.link ?? ""} onChange={(e) => set("link", e.target.value)} className={inputCls} /></Field>
        <Field label="Para quem">
          <select value={b.eligibility} onChange={(e) => set("eligibility", e.target.value as BenefitDraft["eligibility"])} className={inputCls}>
            <option value="students">Só alunos</option>
            <option value="all">Todos que fizeram o diagnóstico</option>
          </select>
        </Field>
        <Field label="Código">
          <select value={b.codeMode} onChange={(e) => set("codeMode", e.target.value as BenefitDraft["codeMode"])} className={inputCls}>
            <option value="none">Sem código</option>
            <option value="shared">Cupom igual para todos</option>
            <option value="unique">Código único por atleta</option>
          </select>
        </Field>
        {b.codeMode === "shared" && <Field label="Cupom"><input value={b.sharedCode ?? ""} onChange={(e) => set("sharedCode", e.target.value)} className={cx(inputCls, "mono")} /></Field>}
        <Field label="Estoque" hint="Vazio = sem limite">
          <input inputMode="numeric" value={b.stock == null ? "" : String(b.stock)} onChange={(e) => set("stock", e.target.value.trim() === "" ? null : Number(e.target.value.replace(/\D/g, "")))} className={inputCls} />
        </Field>
        <Field label="Por pessoa"><input inputMode="numeric" value={String(b.limitPerPerson)} onChange={(e) => set("limitPerPerson", Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1))} className={inputCls} /></Field>
      </div>
      <Field label="Descrição"><textarea value={b.description} onChange={(e) => set("description", e.target.value)} rows={2} className={cx(inputCls, "h-auto md:h-auto py-2")} /></Field>
      <Field label="Como usar"><textarea value={b.howToUse} onChange={(e) => set("howToUse", e.target.value)} rows={2} className={cx(inputCls, "h-auto md:h-auto py-2")} /></Field>
      <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={b.active} onChange={(e) => set("active", e.target.checked)} /> Ativo na área do atleta</label>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" disabled={busy}>{busy ? "Salvando…" : "Salvar benefício"}</Button>
        <Button type="button" variant="ghost" onClick={onDone}>Cancelar</Button>
        <Msg m={msg} />
      </div>
    </form>
  );
}

export function RedemptionStatus({ id, status, canEdit }: { id: string; status: string; canEdit: boolean }) {
  const [busy, start] = useTransition();
  const router = useRouter();
  if (!canEdit) return <span>{status}</span>;
  return (
    <select
      defaultValue={status}
      disabled={busy}
      aria-label="Situação do resgate"
      onChange={(e) =>
        start(async () => {
          const r = await setRedemptionAction(id, e.target.value as "resgatado" | "utilizado" | "cancelado");
          if (!r.ok) alert(r.error);
          router.refresh();
        })
      }
      className="h-7 rounded-sm border border-line-strong bg-bg px-1.5 text-[12px]"
    >
      <option value="resgatado">Resgatado</option>
      <option value="utilizado">Utilizado</option>
      <option value="cancelado">Cancelado</option>
    </select>
  );
}

// ── WhatsApp do time de vendas ───────────────────────────────────────────────
export function SalesWhatsappForm({ value, meta, canEdit }: { value: string; meta: string; canEdit: boolean }) {
  const [v, setV] = useState(value);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const stepUp = useStepUp();
  const router = useRouter();
  return (
    <Panel eyebrow="Vendas" title="WhatsApp para tirar dúvidas">
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await saveSalesWhatsappAction(v);
            if (stepUp(r)) return;
            if (!r.ok) return setMsg({ ok: false, text: r.error });
            setMsg({ ok: true, text: r.data!.site === "ok" ? "Salvo e já no ar." : "Salvo. O site atualiza em até 5 minutos." });
            router.refresh();
          });
        }}
      >
        <p className="text-[12.5px] text-fg-2">Aparece no site como “Tirar dúvidas no WhatsApp” (como participar, rodapé e fim do cadastro). Vazio esconde o botão.</p>
        <Field label="Link do WhatsApp" hint="Formato https://wa.me/5561999999999">
          <input value={v} onChange={(e) => setV(e.target.value)} disabled={!canEdit} inputMode="url" placeholder="https://wa.me/55…" className={cx(inputCls, "mono")} />
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          {canEdit && <Button variant="primary" disabled={busy}>{busy ? "Salvando…" : "Salvar"}</Button>}
          {value && (
            <a href={value} target="_blank" rel="noreferrer" className="text-[12px] text-fg-3 underline-offset-2 hover:underline">
              Testar o link atual
            </a>
          )}
          {msg ? <Msg m={msg} /> : <span className="text-[12px] text-fg-3">{meta}</span>}
        </div>
      </form>
    </Panel>
  );
}

// ── Grupo do projeto (fim do cadastro) ───────────────────────────────────────
const GROUP_MODES: { id: "off" | "popup" | "redirect"; label: string; hint: string }[] = [
  { id: "off", label: "Desligado", hint: "O fim do cadastro não fala do grupo." },
  { id: "popup", label: "Pop-up", hint: "Abre uma janela com o botão “Entrar no grupo”." },
  { id: "redirect", label: "Redirecionar", hint: "Leva a pessoa direto ao grupo, com 5 segundos para cancelar." },
];

export function GroupForm({ url, mode, meta, canEdit }: { url: string; mode: "off" | "popup" | "redirect"; meta: string; canEdit: boolean }) {
  const [v, setV] = useState(url);
  const [m, setM] = useState(mode);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const stepUp = useStepUp();
  const router = useRouter();
  return (
    <Panel eyebrow="Cadastro" title="Grupo do projeto">
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await saveGroupAction(v, m);
            if (stepUp(r)) return;
            if (!r.ok) return setMsg({ ok: false, text: r.error });
            setMsg({ ok: true, text: r.data!.site === "ok" ? "Salvo e já no ar." : "Salvo. O site atualiza em até 5 minutos." });
            router.refresh();
          });
        }}
      >
        <p className="text-[12.5px] text-fg-2">O que acontece quando a pessoa termina o cadastro de interesse.</p>
        <Field label="Link do grupo" hint="Convite do WhatsApp: https://chat.whatsapp.com/…">
          <input value={v} onChange={(e) => setV(e.target.value)} disabled={!canEdit} inputMode="url" placeholder="https://chat.whatsapp.com/…" className={cx(inputCls, "mono")} />
        </Field>
        <fieldset className="grid gap-1.5" disabled={!canEdit}>
          <legend className="mb-1 text-[12px] text-fg-3">Ao terminar o cadastro</legend>
          {GROUP_MODES.map((o) => (
            <label key={o.id} className="flex cursor-pointer items-start gap-2 text-[12.5px]">
              <input type="radio" name="groupMode" value={o.id} checked={m === o.id} onChange={() => setM(o.id)} className="mt-0.5" />
              <span>
                <span className="text-fg">{o.label}</span>
                <span className="text-fg-3"> · {o.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="flex flex-wrap items-center gap-3">
          {canEdit && <Button variant="primary" disabled={busy}>{busy ? "Salvando…" : "Salvar"}</Button>}
          {url && (
            <a href={url} target="_blank" rel="noreferrer" className="text-[12px] text-fg-3 underline-offset-2 hover:underline">
              Testar o link atual
            </a>
          )}
          {msg ? <Msg m={msg} /> : <span className="text-[12px] text-fg-3">{meta}</span>}
        </div>
      </form>
    </Panel>
  );
}

// ── Senha da área (link para o atleta criar uma senha nova) ─────────────────
export function PasswordLinkButton({ leadId }: { leadId: string }) {
  const [res, setRes] = useState<{ url: string; whatsapp: string | null } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, start] = useTransition();
  const stepUp = useStepUp();
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="primary"
          disabled={busy}
          onClick={() =>
            start(async () => {
              const r = await passwordLinkAction(leadId);
              if (stepUp(r)) return;
              if (!r.ok) return setMsg(r.error);
              setMsg(null);
              setCopied(false);
              setRes(r.data!);
            })
          }
        >
          {busy ? "Gerando…" : res ? "Gerar outro link" : "Gerar link de criar senha"}
        </Button>
        {msg && <span className="text-[12px] text-danger">{msg}</span>}
      </div>
      {res && (
        <div className="grid gap-2">
          <input readOnly value={res.url} onFocus={(e) => e.currentTarget.select()} className={cx(inputCls, "mono text-[11px]")} aria-label="Link de criar senha" />
          <div className="flex flex-wrap gap-3">
            {res.whatsapp && (
              <a href={res.whatsapp} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center rounded-md border border-line px-3 text-[12.5px] hover:border-fg-3">
                Enviar no WhatsApp do atleta
              </a>
            )}
            <button
              type="button"
              onClick={() => navigator.clipboard.writeText(res.url).then(() => setCopied(true)).catch(() => undefined)}
              className="inline-flex h-8 items-center rounded-md border border-line px-3 text-[12.5px] hover:border-fg-3"
            >
              {copied ? "Copiado" : "Copiar link"}
            </button>
          </div>
          <p className="text-[12px] text-fg-3">Vale 48 horas e uma vez só. Ao criar a senha, o atleta já entra no perfil.</p>
        </div>
      )}
    </div>
  );
}

// ── Compra na área do atleta (link e valor só para quem entrou no perfil) ─────
export function BuyForm({ value, meta, canEdit }: { value: { url: string; plan: string; total: number; installments: number; popup: boolean }; meta: string; canEdit: boolean }) {
  const [popup, setPopup] = useState(value.popup);
  const [url, setUrl] = useState(value.url);
  const [plan, setPlan] = useState(value.plan);
  const [total, setTotal] = useState(value.total ? String(value.total).replace(".", ",") : "");
  const [inst, setInst] = useState(String(value.installments || 1));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const stepUp = useStepUp();
  const router = useRouter();
  const t = Number(total.replace(/\./g, "").replace(",", ".")) || 0;
  const n = Math.max(1, Number(inst) || 1);
  const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return (
    <Panel eyebrow="Vendas" title="Compra na área do atleta">
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await saveBuyAction({ url, plan, total: t, installments: n, popup });
            if (stepUp(r)) return;
            if (!r.ok) return setMsg({ ok: false, text: r.error });
            setMsg({ ok: true, text: r.data!.site === "ok" ? "Salvo e já no ar." : "Salvo. O site atualiza em até 5 minutos." });
            router.refresh();
          });
        }}
      >
        <p className="text-[12.5px] text-fg-2">Cartão &quot;Garanta sua vaga&quot; no topo da área do atleta. O valor aparece só para quem entrou no perfil; a página pública continua sem preço. Quem já é aluno não vê.</p>
        <Field label="Link de compra" hint="Checkout da Runy">
          <input value={url} onChange={(e) => setUrl(e.target.value)} disabled={!canEdit} inputMode="url" placeholder="https://www.runyapp.com/checkout/…" className={cx(inputCls, "mono")} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Plano">
            <input value={plan} onChange={(e) => setPlan(e.target.value)} disabled={!canEdit} maxLength={80} placeholder="Plano quadrimestral" className={inputCls} />
          </Field>
          <Field label="Valor total (R$)">
            <input value={total} onChange={(e) => setTotal(e.target.value.replace(/[^\d,.]/g, ""))} disabled={!canEdit} inputMode="decimal" placeholder="1540" className={cx(inputCls, "mono")} />
          </Field>
          <Field label="Parcelas no cartão">
            <input value={inst} onChange={(e) => setInst(e.target.value.replace(/\D/g, "").slice(0, 2))} disabled={!canEdit} inputMode="numeric" className={cx(inputCls, "mono")} />
          </Field>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-[12.5px] text-fg-2">
          <input type="checkbox" checked={popup} onChange={(e) => setPopup(e.target.checked)} disabled={!canEdit} />
          Mostrar pop-up ao abrir Meu progresso (uma vez por dia), com Comprar e Tirar dúvidas no WhatsApp
        </label>
        {t > 0 && <p className="text-[12px] text-fg-3">O atleta vê: {n > 1 ? `${n}x de ${brl(t / n)} no cartão, ou ${brl(t)} à vista` : brl(t)}.</p>}
        <div className="flex flex-wrap items-center gap-3">
          {canEdit && <Button variant="primary" disabled={busy}>{busy ? "Salvando…" : "Salvar"}</Button>}
          {value.url && (
            <a href={value.url} target="_blank" rel="noreferrer" className="text-[12px] text-fg-3 underline-offset-2 hover:underline">
              Testar o link atual
            </a>
          )}
          {msg ? <Msg m={msg} /> : <span className="text-[12px] text-fg-3">{meta}</span>}
        </div>
      </form>
    </Panel>
  );
}
