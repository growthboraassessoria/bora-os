"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Minus, Plus, Trash2, X } from "lucide-react";
import type { LeadRow } from "@/lib/builder";
import { boraId, num, date, phone } from "@/lib/format";
import { Avatar } from "@/components/Avatar";
import { Button, Chip, Empty, inputCls, th, td, cx } from "@/components/ui";
import { useStepUp } from "@/components/useStepUp";
import { bulkDeleteLeads, bulkEditTags } from "./actions";

type SP = Record<string, string | undefined>;
type Props = {
  rows: LeadRow[];
  sp: SP;
  canEdit: boolean;
  canDelete: boolean;
};

function href(sp: SP, patch: SP) {
  const next = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...sp, ...patch })) if (value) next.set(key, value);
  return `?${next}`;
}

function SortTh({ sp, col, children, className }: { sp: SP; col: string; children: React.ReactNode; className?: string }) {
  const on = (sp.sort ?? "created_at") === col;
  const dir = on && (sp.dir ?? "desc") === "desc" ? "asc" : "desc";
  return (
    <th className={cx(th, className)}>
      <Link href={href(sp, { sort: col, dir, page: undefined, id: undefined })} scroll={false} className={cx("hover:text-fg", on && "text-fg-2")}>
        {children}{on ? ((sp.dir ?? "desc") === "desc" ? " ↓" : " ↑") : ""}
      </Link>
    </th>
  );
}

function Checkbox({ checked, mixed, label, onChange }: { checked: boolean; mixed?: boolean; label: string; onChange: (checked: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = !!mixed;
  }, [mixed]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      aria-label={label}
      onChange={(event) => onChange(event.target.checked)}
      onClick={(event) => event.stopPropagation()}
      className="relative z-[2] h-3.5 w-3.5 cursor-pointer"
    />
  );
}

export function LeadBulkTable({ rows, sp, canEdit, canDelete }: Props) {
  const canSelect = canEdit || canDelete;
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [tags, setTags] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const stepUp = useStepUp();
  const rowKey = rows.map((row) => row.id).join(",");
  const all = rows.length > 0 && selected.size === rows.length;

  useEffect(() => {
    const current = new Set(rowKey ? rowKey.split(",") : []);
    setSelected((before) => new Set([...before].filter((id) => current.has(id))));
  }, [rowKey]);

  const toggle = (id: string, checked: boolean) => {
    setMessage(null);
    setConfirmingDelete(false);
    setSelected((before) => {
      const next = new Set(before);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const applyTags = (mode: "add" | "remove") => {
    start(async () => {
      setMessage(null);
      const result = await bulkEditTags([...selected], tags.split(","), mode);
      if (!result.ok) return setMessage({ text: result.error, error: true });
      const { updated, failed } = result.data!;
      setTags("");
      setSelected(new Set());
      setMessage({
        text: `${num(updated)} ${updated === 1 ? "cadastro atualizado" : "cadastros atualizados"}${failed ? ` · ${num(failed)} não ${failed === 1 ? "pôde" : "puderam"} ser alterado${failed === 1 ? "" : "s"}` : ""}.`,
        error: failed > 0,
      });
      router.refresh();
    });
  };

  const removeSelected = () => {
    const deleting = [...selected];
    start(async () => {
      setMessage(null);
      const result = await bulkDeleteLeads(deleting);
      if (stepUp(result)) return;
      if (!result.ok) return setMessage({ text: result.error, error: true });
      const { deleted, failed } = result.data!;
      setSelected(new Set());
      setConfirmingDelete(false);
      setMessage({
        text: `${num(deleted)} ${deleted === 1 ? "cadastro excluído" : "cadastros excluídos"}${failed ? ` · ${num(failed)} não ${failed === 1 ? "pôde" : "puderam"} ser excluído${failed === 1 ? "" : "s"}` : ""}.`,
        error: failed > 0,
      });
      if (sp.id && deleting.includes(sp.id)) router.replace(href(sp, { id: undefined }), { scroll: false });
      else router.refresh();
    });
  };

  return (
    <div className="hidden min-h-0 flex-1 flex-col md:flex">
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full min-w-[920px]">
          <thead className="sticky top-0 z-10 bg-bg">
            <tr>
              {canSelect && (
                <th className={cx(th, "w-10 px-3")}>
                  <Checkbox
                    checked={all}
                    mixed={selected.size > 0 && !all}
                    label={`Selecionar os ${rows.length} cadastros desta página`}
                    onChange={(checked) => {
                      setMessage(null);
                      setConfirmingDelete(false);
                      setSelected(checked ? new Set(rows.map((row) => row.id)) : new Set());
                    }}
                  />
                </th>
              )}
              <SortTh sp={sp} col="bora_number">BORA ID</SortTh>
              <SortTh sp={sp} col="first_name">Nome</SortTh>
              <SortTh sp={sp} col="city">Cidade</SortTh>
              <th className={th}>WhatsApp</th>
              <th className={th}>Origem</th>
              <th className={`${th} text-right`}>Indicou</th>
              <th className={th}>Sinais</th>
              <SortTh sp={sp} col="created_at" className="text-right">Entrou</SortTh>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const open = sp.id === row.id;
              const marked = selected.has(row.id);
              return (
                <tr key={row.id} className={cx("group relative hover:bg-surface-2", (open || marked) && "bg-surface-2")}>
                  {canSelect && (
                    <td className={cx(td, "relative z-[2] w-10 px-3")}>
                      <Checkbox checked={marked} label={`Selecionar ${row.first_name} ${row.last_name}`} onChange={(checked) => toggle(row.id, checked)} />
                    </td>
                  )}
                  <td className={`${td} mono text-fg-3`}>
                    {open && <span className="absolute inset-y-0 left-0 w-[2px] bg-active" />}
                    <Link href={href(sp, { id: row.id })} scroll={false} className="after:absolute after:inset-0">{boraId(row.bora_number)}</Link>
                  </td>
                  <td className={`${td} max-w-[240px] text-fg`}>
                    <span className="flex items-center gap-2">
                      {!row.anonymized_at && <Avatar url={row.photo_url} name={`${row.first_name} ${row.last_name}`} size={22} />}
                      <span className="truncate">{row.anonymized_at ? <span className="text-fg-3">Anonimizado</span> : `${row.first_name} ${row.last_name}`}</span>
                    </span>
                  </td>
                  <td className={td}>{row.city} <span className="text-fg-3">{row.state}</span></td>
                  <td className={`${td} mono text-fg-2`}>{phone(row.phone)}</td>
                  <td className={td}>{row.referred_by ? <span>indicação <span className="mono text-fg-3">{row.referred_by}</span></span> : <span className="text-fg-2">{row.utm.source ?? "(direto)"}</span>}</td>
                  <td className={`${td} num text-right`}>{row.direct ? num(row.direct) : <span className="text-fg-3">—</span>}</td>
                  <td className={td}>
                    <span className="flex gap-1">
                      {row.founder && <Chip tone="signal">fundador</Chip>}
                      {row.answered && <Chip>respondeu</Chip>}
                      {row.source !== "lp" && <Chip tone="outline">{row.source}</Chip>}
                      {(row.tags ?? []).slice(0, 2).map((tag) => <Chip key={tag} tone="outline">{tag}</Chip>)}
                    </span>
                  </td>
                  <td className={`${td} mono text-right text-fg-3`}>{date(row.created_at)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && <Empty title="Nenhum cadastro com esses filtros." />}
      </div>

      {(selected.size > 0 || message) && (
        <div className={cx("shrink-0 border-t px-4 py-2", message?.error ? "border-danger/40 bg-danger-soft" : "border-line bg-surface")}>
          {selected.size > 0 && !confirmingDelete && (
            <div className="flex flex-wrap items-center gap-2">
              <Chip tone="signal">{num(selected.size)} nesta página</Chip>
              {canEdit && (
                <>
                  <input
                    value={tags}
                    onChange={(event) => setTags(event.target.value)}
                    className={cx(inputCls, "w-64")}
                    placeholder="Etiqueta(s), separadas por vírgula"
                    aria-label="Etiquetas para a ação em massa"
                    maxLength={819}
                    disabled={busy}
                  />
                  <Button disabled={busy || !tags.trim()} onClick={() => applyTags("add")}><Plus size={13} />Adicionar</Button>
                  <Button disabled={busy || !tags.trim()} onClick={() => applyTags("remove")}><Minus size={13} />Remover</Button>
                </>
              )}
              {canDelete && <Button variant="danger" disabled={busy} onClick={() => setConfirmingDelete(true)}><Trash2 size={13} />Excluir</Button>}
              <Button variant="ghost" disabled={busy} onClick={() => setSelected(new Set())}><X size={13} />Limpar</Button>
            </div>
          )}

          {selected.size > 0 && confirmingDelete && (
            <div className="flex flex-wrap items-center gap-2">
              <p className="mr-2 text-[12.5px] text-fg-2">
                Excluir {num(selected.size)} {selected.size === 1 ? "cadastro" : "cadastros"}? Contatos e respostas sairão da base. Não tem volta.
              </p>
              <Button variant="danger" disabled={busy} onClick={removeSelected}>{busy ? "Excluindo…" : `Sim, excluir ${num(selected.size)}`}</Button>
              <Button variant="ghost" disabled={busy} onClick={() => setConfirmingDelete(false)}>Cancelar</Button>
            </div>
          )}

          {message && (
            <div className={cx("flex items-center justify-between gap-3 text-[12.5px]", selected.size > 0 && "mt-2")}>
              <p className={message.error ? "text-danger" : "text-fg-2"}>{message.text}</p>
              <button className="press text-fg-3 hover:text-fg" onClick={() => setMessage(null)} aria-label="Fechar mensagem"><X size={14} /></button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
