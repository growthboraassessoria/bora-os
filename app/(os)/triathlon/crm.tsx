"use client";
// Gestão de candidatos: situação no funil, responsável, próximo passo e registro de contatos.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, inputCls, cx } from "@/components/ui";
import { LOST_REASONS, NOTE_KINDS, PIPELINE } from "@/lib/triathlon/types";
import { toLocalInput } from "@/lib/triathlon/crm";
import { addNoteAction, setStatusAction, updateCrmAction } from "./actions";

function Msg({ m }: { m: { ok: boolean; text: string } | null }) {
  if (!m) return null;
  return <span className={cx("text-[12px]", m.ok ? "text-fg-2" : "text-danger")}>{m.text}</span>;
}

/** Troca a situação (coluna do funil). "Perdido" abre a escolha do motivo. */
export function StatusSelect({ leadId, value, canEdit, compact = false }: { leadId: string; value: string; canEdit: boolean; compact?: boolean }) {
  const [pendingLost, setPendingLost] = useState(false);
  const [reason, setReason] = useState(LOST_REASONS[0]);
  const [other, setOther] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const save = (status: string, lost?: string) =>
    start(async () => {
      const r = await setStatusAction(leadId, status, lost);
      setMsg(r.ok ? null : { ok: false, text: r.error });
      if (r.ok) {
        setPendingLost(false);
        router.refresh();
      }
    });
  return (
    <div className="grid gap-1.5">
      <select
        aria-label="Situação"
        value={pendingLost ? "lost" : value}
        disabled={!canEdit || busy}
        onChange={(e) => (e.target.value === "lost" ? setPendingLost(true) : (setPendingLost(false), save(e.target.value)))}
        className={cx(inputCls, compact && "h-7 px-1.5 text-[11.5px]")}
      >
        {PIPELINE.map((p) => (
          <option key={p.id} value={p.id}>{p.label}</option>
        ))}
      </select>
      {pendingLost && (
        <div className="grid gap-1.5 rounded-sm border border-line-strong p-2">
          <select value={reason} onChange={(e) => setReason(e.target.value)} className={cx(inputCls, "h-7 text-[11.5px]")} aria-label="Motivo da perda">
            {LOST_REASONS.map((r) => <option key={r}>{r}</option>)}
          </select>
          {reason === "Outro" && <input value={other} onChange={(e) => setOther(e.target.value)} placeholder="Qual?" maxLength={160} className={cx(inputCls, "h-7 text-[11.5px]")} />}
          <div className="flex gap-1.5">
            <Button variant="primary" className="h-7 px-2 text-[11.5px]" disabled={busy} onClick={() => save("lost", reason === "Outro" ? other || "Outro" : reason)}>Marcar perdido</Button>
            <Button className="h-7 px-2 text-[11.5px]" onClick={() => setPendingLost(false)}>Cancelar</Button>
          </div>
        </div>
      )}
      <Msg m={msg} />
    </div>
  );
}

/** Responsável pelo candidato. */
export function OwnerSelect({ leadId, ownerId, ownerName, team, me, canEdit }: { leadId: string; ownerId: string | null; ownerName: string | null; team: { id: string; name: string }[]; me: string; canEdit: boolean }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const opts = [...team];
  if (ownerId && !opts.some((t) => t.id === ownerId)) opts.unshift({ id: ownerId, name: ownerName ?? "Responsável" });
  const save = (owner: string | null) =>
    start(async () => {
      const r = await updateCrmAction(leadId, { owner });
      setMsg(r.ok ? { ok: true, text: "Salvo." } : { ok: false, text: r.error });
      if (r.ok) router.refresh();
    });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label="Responsável" value={ownerId ?? ""} disabled={!canEdit || busy} onChange={(e) => save(e.target.value || null)} className={cx(inputCls, "min-w-[180px] flex-1")}>
        <option value="">Sem responsável</option>
        {opts.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      {canEdit && ownerId !== me && (
        <Button disabled={busy} onClick={() => save("me")}>Assumir</Button>
      )}
      <Msg m={msg} />
    </div>
  );
}

const QUICK: { label: string; days: number }[] = [
  { label: "Hoje", days: 0 },
  { label: "Amanhã", days: 1 },
  { label: "Em 3 dias", days: 3 },
  { label: "Em 1 semana", days: 7 },
];
function plusDays(days: number) {
  const d = new Date(Date.now() + days * 86_400_000);
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(d);
  return `${day}T${days === 0 ? new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo", hour: "2-digit" }).format(new Date(Date.now() + 3_600_000)) : "09"}:00`;
}

/** Próximo passo: o que fazer e quando. */
export function NextActionForm({ leadId, at, what, canEdit }: { leadId: string; at: string | null; what: string | null; canEdit: boolean }) {
  const [v, setV] = useState(toLocalInput(at));
  const [t, setT] = useState(what ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const save = (nextAt: string | null, nextWhat: string | null) =>
    start(async () => {
      const r = await updateCrmAction(leadId, { nextActionAt: nextAt, nextAction: nextWhat });
      setMsg(r.ok ? { ok: true, text: "Salvo." } : { ok: false, text: r.error });
      if (r.ok) router.refresh();
    });
  return (
    <form
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        save(v || null, t || null);
      }}
    >
      <div className="grid gap-2 sm:grid-cols-[1fr_200px]">
        <Field label="O que fazer">
          <input value={t} onChange={(e) => setT(e.target.value)} disabled={!canEdit} maxLength={160} placeholder="Ex.: ligar para apresentar o plano" className={inputCls} />
        </Field>
        <Field label="Quando (horário de Brasília)">
          <input type="datetime-local" value={v} onChange={(e) => setV(e.target.value)} disabled={!canEdit} className={inputCls} />
        </Field>
      </div>
      {canEdit && (
        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK.map((q) => (
            <button key={q.label} type="button" onClick={() => setV(plusDays(q.days))} className="h-7 rounded-sm border border-line-strong px-2 text-[11.5px] text-fg-2 hover:text-fg">
              {q.label}
            </button>
          ))}
          <Button variant="primary" disabled={busy} className="ml-auto">{busy ? "Salvando…" : "Salvar próximo passo"}</Button>
          {at && <Button type="button" disabled={busy} onClick={() => { setV(""); setT(""); save(null, null); }}>Concluído / limpar</Button>}
        </div>
      )}
      <Msg m={msg} />
    </form>
  );
}

/** Registrar contato: o que aconteceu e, se quiser, já marcar o próximo passo. */
export function NoteForm({ leadId, canEdit }: { leadId: string; canEdit: boolean }) {
  const [kind, setKind] = useState("whatsapp");
  const [body, setBody] = useState("");
  const [nextAt, setNextAt] = useState("");
  const [nextWhat, setNextWhat] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  if (!canEdit) return null;
  return (
    <form
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await addNoteAction(leadId, kind, body, nextAt ? { at: nextAt, what: nextWhat || null } : undefined);
          setMsg(r.ok ? { ok: true, text: "Registrado." } : { ok: false, text: r.error });
          if (r.ok) {
            setBody("");
            setNextAt("");
            setNextWhat("");
            router.refresh();
          }
        });
      }}
    >
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Tipo de registro">
        {NOTE_KINDS.map((k) => (
          <button
            key={k.id}
            type="button"
            role="radio"
            aria-checked={kind === k.id}
            onClick={() => setKind(k.id)}
            className={cx("h-7 rounded-sm border px-2 text-[11.5px]", kind === k.id ? "border-signal bg-signal text-signal-ink" : "border-line-strong text-fg-2 hover:text-fg")}
          >
            {k.label}
          </button>
        ))}
      </div>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} maxLength={2000} placeholder="O que foi conversado, objeções, combinados…" className={cx(inputCls, "h-auto py-2")} />
      <details className="text-[12px] text-fg-2">
        <summary className="cursor-pointer">Marcar o próximo passo junto</summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_200px]">
          <input value={nextWhat} onChange={(e) => setNextWhat(e.target.value)} maxLength={160} placeholder="O que fazer" className={inputCls} />
          <input type="datetime-local" value={nextAt} onChange={(e) => setNextAt(e.target.value)} className={inputCls} aria-label="Quando" />
        </div>
      </details>
      <div className="flex items-center gap-3">
        <Button variant="primary" disabled={busy || !body.trim()}>{busy ? "Salvando…" : "Registrar"}</Button>
        <Msg m={msg} />
      </div>
      <p className="text-[11.5px] text-fg-3">Contato registrado (WhatsApp, ligação, e-mail ou reunião) move &quot;Novo&quot; para &quot;Em contato&quot; e, sem responsável, coloca você.</p>
    </form>
  );
}

/** Botão rápido do cartão: colocar o candidato na minha fila. */
export function AssumeButton({ leadId }: { leadId: string }) {
  const [busy, start] = useTransition();
  const router = useRouter();
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() =>
        start(async () => {
          const r = await updateCrmAction(leadId, { owner: "me" });
          if (r.ok) router.refresh();
        })
      }
      className="h-7 rounded-sm border border-line-strong px-2 text-[11.5px] text-fg-2 hover:border-fg-3 hover:text-fg disabled:opacity-50"
    >
      {busy ? "…" : "Assumir"}
    </button>
  );
}
