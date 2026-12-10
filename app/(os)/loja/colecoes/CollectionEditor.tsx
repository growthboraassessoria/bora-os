"use client";
// Ficha da coleção (manual, como na Shopify): título, endereço, descrição, imagem, ordem e os produtos na ordem da vitrine.
import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ChevronLeft, ImagePlus, Search, Trash2, X } from "lucide-react";
import { Button, Chip, Field, cx, inputCls } from "@/components/ui";
import { PSTATUS, photoSrc, slugify, type CollectionInput, type CStatus } from "@/lib/loja/catalog-types";
import { removeCollectionAction, saveCollectionAction } from "../produtos/actions";
import { Thumb } from "../produtos/CatalogTabs";

type P = { id: string; name: string; status: CStatus; image: string; main: string };

export function CollectionEditor({ initial, products, base, canEdit, saved, storeUrl }: { initial: CollectionInput; products: P[]; base: string; canEdit: boolean; saved: boolean; storeUrl: string }) {
  const router = useRouter();
  const [f, setF] = useState<CollectionInput>(initial);
  const [q, setQ] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(saved ? { ok: true, text: "Coleção salva." } : null);
  const [busy, start] = useTransition();
  const [up, setUp] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof CollectionInput>(k: K, v: CollectionInput[K]) => setF((x) => ({ ...x, [k]: v }));
  const byId = new Map(products.map((p) => [p.id, p]));
  const t = q.trim().toLowerCase();
  const options = products.filter((p) => !f.productIds.includes(p.id) && (!t || p.name.toLowerCase().includes(t))).slice(0, 8);
  const slug = f.slug || slugify(f.name) || "endereco";

  const move = (i: number, d: -1 | 1) => {
    const ids = [...f.productIds];
    const j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    set("productIds", ids);
  };
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setUp(true);
    const fd = new FormData();
    fd.append("file", file);
    const r = await fetch("/loja/midia/upload", { method: "POST", body: fd }).then((x) => x.json()).catch(() => ({ ok: false, error: "Falha de conexão." }));
    setUp(false);
    if (fileRef.current) fileRef.current.value = "";
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    set("image", r.url);
  };
  const save = () => start(async () => {
    setMsg(null);
    const r = await saveCollectionAction(f);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    router.replace(`/loja/colecoes/${encodeURIComponent(r.data!.id)}?salvo=${Date.now()}`, { scroll: false });
  });
  const remove = () => start(async () => {
    const r = await removeCollectionAction(initial.id!);
    if (!r.ok) {
      setConfirmDel(false);
      return setMsg({ ok: false, text: r.error });
    }
    router.push("/loja/colecoes");
  });
  const img = photoSrc(f.image, base);

  return (
    <div className="p-4 pb-24 md:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Link href="/loja/colecoes" aria-label="Voltar para coleções" className="grid h-8 w-8 shrink-0 place-items-center rounded-sm border border-line-strong hover:bg-surface-2"><ChevronLeft size={16} /></Link>
          <h1 className="min-w-0 truncate text-[18px] font-semibold tracking-tight">{initial.id ? initial.name : "Criar coleção"}</h1>
        </div>
        <div className="flex items-center gap-2 max-md:w-full">
          {initial.id && storeUrl && <a href={`${storeUrl}/colecao/${initial.slug}`} target="_blank" rel="noreferrer" className="eyebrow hover:text-fg">ver na loja ↗</a>}
          {canEdit && <Button variant="primary" onClick={save} disabled={busy || up} className="max-md:flex-1">{busy ? "Salvando…" : "Salvar"}</Button>}
        </div>
      </div>
      {msg && <p role="status" className={cx("mb-3 rounded-sm border px-3 py-2", msg.ok ? "border-line bg-surface-2 text-fg-2" : "border-danger/40 bg-danger-soft text-danger")}>{msg.text}</p>}

      <fieldset disabled={!canEdit || busy} className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid min-w-0 content-start gap-4">
          <section className="space-y-3 rounded-md border border-line bg-surface p-4">
            <Field label="Título"><input value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Camisetas" className={inputCls} /></Field>
            <Field label="Descrição" hint="Aparece no topo da página da coleção."><textarea value={f.description} onChange={(e) => set("description", e.target.value)} rows={3} className={cx(inputCls, "!h-auto py-2")} /></Field>
          </section>

          <section className="rounded-md border border-line bg-surface">
            <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
              <h2 className="text-[13.5px] font-semibold">Produtos</h2>
              <span className="mono text-[11px] text-fg-3">{f.productIds.length} · ordem da vitrine</span>
            </header>
            <div className="p-4">
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-3" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar produto para adicionar" aria-label="Buscar produto" className={cx(inputCls, "pl-8 md:pl-8")} />
              </div>
              {(t || !f.productIds.length) && options.length > 0 && (
                <ul className="mt-1 rounded-sm border border-line-strong bg-bg py-1">
                  {options.map((p) => (
                    <li key={p.id}>
                      <button type="button" onClick={() => { set("productIds", [...f.productIds, p.id]); setQ(""); }} className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left hover:bg-surface-2">
                        <Thumb src={photoSrc(p.image, base, true)} size={28} />
                        <span className="min-w-0 flex-1 truncate">{p.name}</span>
                        <Chip tone={PSTATUS[p.status].tone}>{PSTATUS[p.status].label}</Chip>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <ol className="mt-3 divide-y divide-line rounded-sm border border-line">
                {f.productIds.map((id, i) => {
                  const p = byId.get(id);
                  if (!p) return null;
                  const main = initial.id && p.main === initial.slug;
                  return (
                    <li key={id} className="flex items-center gap-2 px-2.5 py-1.5">
                      <span className="num w-5 shrink-0 text-right text-[11px] text-fg-3">{i + 1}</span>
                      <Thumb src={photoSrc(p.image, base, true)} size={32} />
                      <Link href={`/loja/produtos/${encodeURIComponent(p.id)}`} className="min-w-0 flex-1 truncate hover:underline">{p.name}</Link>
                      {main ? <Chip tone="outline" className="max-sm:hidden">principal</Chip> : null}
                      {p.status !== "active" && <Chip tone={PSTATUS[p.status].tone} className="max-sm:hidden">{PSTATUS[p.status].label}</Chip>}
                      <button type="button" aria-label="Subir" disabled={i === 0} onClick={() => move(i, -1)} className="grid h-8 w-8 place-items-center text-fg-3 hover:text-fg disabled:opacity-30"><ArrowUp size={14} /></button>
                      <button type="button" aria-label="Descer" disabled={i === f.productIds.length - 1} onClick={() => move(i, 1)} className="grid h-8 w-8 place-items-center text-fg-3 hover:text-fg disabled:opacity-30"><ArrowDown size={14} /></button>
                      <button type="button" aria-label="Tirar da coleção" disabled={!!main} title={main ? "É a coleção principal deste produto: troque no produto" : undefined} onClick={() => set("productIds", f.productIds.filter((x) => x !== id))} className="grid h-8 w-8 place-items-center text-fg-3 hover:text-danger disabled:opacity-30"><X size={14} /></button>
                    </li>
                  );
                })}
                {!f.productIds.length && <li className="px-3 py-6 text-center text-fg-3">Nenhum produto. Busque acima para adicionar.</li>}
              </ol>
            </div>
          </section>
        </div>

        <div className="grid min-w-0 content-start gap-4">
          <section className="space-y-3 rounded-md border border-line bg-surface p-4">
            <span className="eyebrow block">Imagem</span>
            <div className="relative aspect-[16/9] overflow-hidden rounded-sm border border-line bg-surface-3">
              {img ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={img} alt="" className="h-full w-full object-cover" />
              ) : <span className="mono absolute inset-0 grid place-items-center break-all p-3 text-center text-[11px] text-fg-3">{f.image || "sem imagem"}</span>}
            </div>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" className="hidden" onChange={(e) => upload(e.target.files?.[0])} aria-label="Enviar imagem" />
            <div className="flex gap-2">
              <Button type="button" onClick={() => fileRef.current?.click()} disabled={up} className="flex-1"><ImagePlus size={14} />{up ? "Enviando…" : "Enviar"}</Button>
              {f.image && <Button type="button" variant="ghost" onClick={() => set("image", "")} aria-label="Tirar imagem"><Trash2 size={14} /></Button>}
            </div>
            <Field label="ou endereço https://"><input value={f.image.startsWith("https://") ? f.image : ""} onChange={(e) => set("image", e.target.value.trim())} placeholder="https://…" className={inputCls} /></Field>
          </section>
          <section className="space-y-3 rounded-md border border-line bg-surface p-4">
            <Field label="Endereço (slug)" hint={`Na loja: /colecao/${slug}`}>
              <input value={f.slug} onChange={(e) => set("slug", e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-{2,}/g, "-"))} placeholder={slugify(f.name) || "camisetas"} className={cx(inputCls, "mono")} />
            </Field>
            <Field label="Ordem no menu" hint="Menor aparece antes nas abas de coleções da loja.">
              <input value={String(f.position)} onChange={(e) => set("position", Math.max(-1000, Math.min(1000, Number(e.target.value.replace(/[^\d-]/g, "")) || 0)))} inputMode="numeric" className={cx(inputCls, "num")} />
            </Field>
          </section>
          {initial.id && canEdit && (
            <section className="space-y-2 rounded-md border border-line bg-surface p-4">
              {!confirmDel ? <Button type="button" variant="danger" onClick={() => setConfirmDel(true)}><Trash2 size={14} />Excluir coleção</Button> : (
                <>
                  <p className="text-fg-2">A coleção sai da loja. Os produtos continuam no cadastro.</p>
                  <div className="flex gap-2"><Button type="button" variant="danger" onClick={remove} disabled={busy}>Excluir de vez</Button><Button type="button" onClick={() => setConfirmDel(false)}>Cancelar</Button></div>
                </>
              )}
            </section>
          )}
        </div>
      </fieldset>
    </div>
  );
}
