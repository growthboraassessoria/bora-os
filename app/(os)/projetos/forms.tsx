"use client";
// Formulários do módulo Projetos Bora: pastas, ficha do projeto e itens (pendências, decisões, marcos).
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, FolderPlus, Pencil, Plus, Trash2, X } from "lucide-react";
import { Button, Field, inputCls, cx } from "@/components/ui";
import { STATUSES, type ItemKind, type PFolder, type PItem, type PLink, type PProject } from "@/lib/projetos/types";
import { addItem, deleteItem, newFolder, renameFolder, saveProject, toggleItem, type ProjectForm } from "./actions";

const area = cx(inputCls, "h-auto md:h-auto min-h-[88px] py-2 leading-relaxed");

export function NewFolder() {
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  if (!open)
    return (
      <Button onClick={() => setOpen(true)}>
        <FolderPlus size={14} /> Nova pasta
      </Button>
    );
  return (
    <form
      className="flex w-full items-center gap-2 md:w-auto"
      onSubmit={(e) => {
        e.preventDefault();
        const name = String(new FormData(e.currentTarget).get("name") ?? "");
        start(async () => {
          const r = await newFolder(name);
          if (!r.ok) return setErr(r.error);
          setErr(null);
          setOpen(false);
          router.push(`/projetos?pasta=${r.data!.id}`);
        });
      }}
    >
      <input name="name" autoFocus required minLength={2} maxLength={60} placeholder="Nome da pasta" aria-label="Nome da pasta" className={cx(inputCls, "md:w-48")} />
      <Button variant="primary" disabled={busy}>Criar</Button>
      <Button type="button" variant="ghost" onClick={() => setOpen(false)} aria-label="Cancelar">
        <X size={14} />
      </Button>
      {err && <span className="text-[12px] text-danger">{err}</span>}
    </form>
  );
}

export function RenameFolder({ id, name }: { id: string; name: string }) {
  const [busy, start] = useTransition();
  const router = useRouter();
  return (
    <button
      type="button"
      disabled={busy}
      aria-label={`Renomear a pasta ${name}`}
      title="Renomear"
      onClick={() => {
        const next = prompt("Novo nome da pasta", name);
        if (!next || next.trim() === name) return;
        start(async () => {
          const r = await renameFolder(id, next);
          if (!r.ok) alert(r.error);
          router.refresh();
        });
      }}
      className="grid h-8 w-8 shrink-0 place-items-center rounded-sm text-fg-3 opacity-100 hover:bg-surface-2 hover:text-fg lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100"
    >
      <Pencil size={12} />
    </button>
  );
}

/** Ficha do projeto: tudo que o Vault guarda no README e no STATUS, editável. */
export function ProjectEditor({ project, folders }: { project: PProject; folders: PFolder[] }) {
  const [f, setF] = useState<ProjectForm>({
    name: project.name,
    folderId: project.folderId,
    status: project.status,
    summary: project.summary,
    objective: project.objective,
    whereStopped: project.whereStopped,
    nextStep: project.nextStep,
    people: project.people,
    siteUrl: project.siteUrl ?? "",
    codePath: project.codePath ?? "",
    vercelProject: project.vercelProject ?? "",
    links: project.links.length ? project.links : [],
  });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const set = <K extends keyof ProjectForm>(k: K, v: ProjectForm[K]) => {
    setF((x) => ({ ...x, [k]: v }));
    setMsg(null);
  };
  const setLink = (i: number, patch: Partial<PLink>) => set("links", f.links.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveProject(project.id, f);
          setMsg(r.ok ? { ok: true, text: "Ficha salva." } : { ok: false, text: r.error });
          if (r.ok) router.refresh();
        });
      }}
    >
      <div className="grid gap-3 md:grid-cols-[1fr_180px_180px]">
        <Field label="Nome do projeto">
          <input value={f.name} onChange={(e) => set("name", e.target.value)} required minLength={2} maxLength={80} className={inputCls} />
        </Field>
        <Field label="Pasta">
          <select value={f.folderId} onChange={(e) => set("folderId", e.target.value)} className={inputCls}>
            {folders.map((x) => (
              <option key={x.id} value={x.id}>{x.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Status">
          <select value={f.status} onChange={(e) => set("status", e.target.value as ProjectForm["status"])} className={inputCls}>
            {STATUSES.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Resumo" hint="Uma frase. Aparece na lista de projetos.">
        <input value={f.summary} onChange={(e) => set("summary", e.target.value)} maxLength={240} className={inputCls} />
      </Field>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Onde parei">
          <textarea value={f.whereStopped} onChange={(e) => set("whereStopped", e.target.value)} maxLength={4000} rows={5} className={area} />
        </Field>
        <Field label="Próximo passo">
          <textarea value={f.nextStep} onChange={(e) => set("nextStep", e.target.value)} maxLength={3000} rows={5} className={area} />
        </Field>
      </div>
      <Field label="Objetivo">
        <textarea value={f.objective} onChange={(e) => set("objective", e.target.value)} maxLength={3000} rows={3} className={area} />
      </Field>
      <Field label="Pessoas" hint="Quem decide, quem executa. Separe com ·">
        <input value={f.people} onChange={(e) => set("people", e.target.value)} maxLength={400} className={inputCls} />
      </Field>
      <div className="grid gap-3 md:grid-cols-3">
        <Field label="Site publicado">
          <input value={f.siteUrl} onChange={(e) => set("siteUrl", e.target.value)} placeholder="https://" inputMode="url" className={inputCls} />
        </Field>
        <Field label="Pasta do código" hint="Relativa a BORA-ASSESSORIA">
          <input value={f.codePath} onChange={(e) => set("codePath", e.target.value)} placeholder="projetos/…" className={cx(inputCls, "mono")} />
        </Field>
        <Field label="Projeto na Vercel">
          <input value={f.vercelProject} onChange={(e) => set("vercelProject", e.target.value)} className={cx(inputCls, "mono")} />
        </Field>
      </div>

      <div>
        <span className="eyebrow mb-1.5 block">Links</span>
        <ul className="grid gap-2">
          {f.links.map((l, i) => (
            <li key={i} className="grid grid-cols-[1fr_auto] gap-2 md:grid-cols-[200px_1fr_auto]">
              <input value={l.label} onChange={(e) => setLink(i, { label: e.target.value })} placeholder="Nome" aria-label="Nome do link" maxLength={40} className={cx(inputCls, "max-md:col-span-1")} />
              <input value={l.url} onChange={(e) => setLink(i, { url: e.target.value })} placeholder="https://" aria-label="Endereço do link" inputMode="url" className={cx(inputCls, "max-md:order-3 max-md:col-span-2")} />
              <Button type="button" variant="ghost" aria-label="Tirar link" onClick={() => set("links", f.links.filter((_, j) => j !== i))}>
                <X size={14} />
              </Button>
            </li>
          ))}
        </ul>
        {f.links.length < 12 && (
          <Button type="button" variant="ghost" className="mt-2" onClick={() => set("links", [...f.links, { label: "", url: "" }])}>
            <Plus size={14} /> Link
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <Button variant="primary" disabled={busy}>{busy ? "Salvando…" : "Salvar ficha"}</Button>
        {msg && <span className={cx("text-[12px]", msg.ok ? "text-fg-2" : "text-danger")}>{msg.text}</span>}
      </div>
    </form>
  );
}

const KIND_COPY: Record<ItemKind, { add: string; placeholder: string; why?: string }> = {
  pendencia: { add: "Nova pendência", placeholder: "O que falta fazer ou decidir" },
  decisao: { add: "Nova decisão", placeholder: "O que foi decidido", why: "Por quê" },
  marco: { add: "Novo marco", placeholder: "O que aconteceu (publicação, entrega, reunião)" },
};

/** Lista de pendências, decisões ou marcos com marcação e inclusão. */
export function ItemList({ projectId, kind, items, canEdit }: { projectId: string; kind: ItemKind; items: PItem[]; canEdit: boolean }) {
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const copy = KIND_COPY[kind];
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const r = await fn();
      setErr(r.ok ? null : (r.error ?? "Não foi possível."));
      router.refresh();
    });

  return (
    <div>
      {items.length === 0 && !adding && <p className="py-2 text-fg-3">Nada por aqui ainda.</p>}
      <ul className={cx("divide-y divide-line", busy && "opacity-60")}>
        {items.map((it) => (
          <li key={it.id} className="group flex items-start gap-3 py-2.5">
            {kind === "pendencia" ? (
              <button
                type="button"
                disabled={!canEdit || busy}
                aria-pressed={it.done}
                aria-label={it.done ? "Reabrir pendência" : "Marcar como feita"}
                onClick={() => run(() => toggleItem(it.id, !it.done))}
                className={cx("mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-xs border transition-colors", it.done ? "border-active bg-active text-bg" : "border-line-strong hover:border-fg-3")}
              >
                {it.done && <Check size={12} strokeWidth={3} />}
              </button>
            ) : (
              <span className="mono mt-0.5 w-[78px] shrink-0 text-[11px] text-fg-3">{br(it.date)}</span>
            )}
            <div className="min-w-0 flex-1">
              <p className={cx("text-[13px] leading-relaxed", it.done && kind === "pendencia" ? "text-fg-3 line-through" : "text-fg")}>{it.text}</p>
              {(it.why || (kind !== "marco" && it.who)) && (
                <p className="mt-0.5 text-[12px] text-fg-3">
                  {it.why}
                  {it.why && it.who ? " · " : ""}
                  {it.who}
                </p>
              )}
            </div>
            {canEdit && (
              <button
                type="button"
                aria-label="Apagar"
                title="Apagar"
                disabled={busy}
                onClick={() => confirm("Apagar este item?") && run(() => deleteItem(it.id))}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-sm text-fg-3 hover:bg-surface-2 hover:text-danger md:h-6 md:w-6 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
              >
                <Trash2 size={12} />
              </button>
            )}
          </li>
        ))}
      </ul>
      {err && <p className="mt-2 text-[12px] text-danger">{err}</p>}
      {canEdit &&
        (adding ? (
          <form
            className="mt-3 grid gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget);
              const form = e.currentTarget;
              start(async () => {
                const r = await addItem(projectId, kind, String(d.get("text") ?? ""), String(d.get("why") ?? ""), String(d.get("date") ?? ""));
                if (!r.ok) return setErr(r.error);
                setErr(null);
                form.reset();
                setAdding(false);
                router.refresh();
              });
            }}
          >
            <input name="text" autoFocus required minLength={3} maxLength={500} placeholder={copy.placeholder} aria-label={copy.placeholder} className={inputCls} />
            {copy.why && <input name="why" maxLength={500} placeholder={copy.why} aria-label={copy.why} className={inputCls} />}
            {kind !== "pendencia" && <input name="date" type="date" defaultValue={today()} aria-label="Data" className={cx(inputCls, "md:w-44")} />}
            <div className="flex gap-2">
              <Button variant="primary" disabled={busy}>Adicionar</Button>
              <Button type="button" variant="ghost" onClick={() => setAdding(false)}>Cancelar</Button>
            </div>
          </form>
        ) : (
          <Button type="button" variant="ghost" className="mt-2" onClick={() => setAdding(true)}>
            <Plus size={14} /> {copy.add}
          </Button>
        ))}
    </div>
  );
}

function br(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}
function today() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}
