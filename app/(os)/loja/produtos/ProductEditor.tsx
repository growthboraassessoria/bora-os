"use client";
// Ficha do produto no padrão da Shopify: título e descrição, mídia, preço, opções e variantes, organização, SEO.
// As variantes saem das combinações das opções (Cor × Tamanho × Estilo...). Cada linha guarda o id da variante:
// os pedidos apontam para ele, por isso renomear um valor ou uma opção mantém a variante (e o estoque).
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, ChevronLeft, ImagePlus, Link2, Plus, Star, Trash2, X } from "lucide-react";
import { Button, Chip, Field, cx, inputCls } from "@/components/ui";
import { useStepUp } from "@/components/useStepUp";
import {
  MAX_OPTIONS, PSTATUS, combos, comboKey, isColorOption, isSizeOption, margin, photoSrc, slugify, valuesLabel,
  type CStatus, type ProductInput,
} from "@/lib/loja/catalog-types";
import { duplicateProductAction, removeProductAction, saveProductAction } from "./actions";
import { Thumb } from "./CatalogTabs";

type Opt = ProductInput["options"][number];
type Row = Omit<ProductInput["variants"][number], "values"> & { opt: Record<string, string> };
type Col = { slug: string; name: string };

// ---------- dinheiro ----------
const fmt = (c: number | null | undefined) => (c == null ? "" : (c / 100).toFixed(2).replace(".", ","));
function parseMoney(t: string): number | null {
  const v = t.trim();
  if (!v) return null;
  const n = Number(v.includes(",") ? v.replace(/\./g, "").replace(",", ".") : v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}
const brl = (c: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(c / 100);

function Money({ cents, onChange, placeholder, label, className }: { cents: number | null; onChange: (c: number | null) => void; placeholder?: string; label: string; className?: string }) {
  const [t, setT] = useState(fmt(cents));
  useEffect(() => {
    if (parseMoney(t) !== cents) setT(fmt(cents));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cents]);
  return (
    <span className={cx("relative block", className)}>
      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[12px] text-fg-3">R$</span>
      <input value={t} aria-label={label} inputMode="decimal" placeholder={placeholder}
        onChange={(e) => { const v = e.target.value.replace(/[^\d,.]/g, ""); setT(v); onChange(parseMoney(v)); }}
        onBlur={() => setT(fmt(parseMoney(t)))} className={cx(inputCls, "num pl-8 text-right md:pl-8")} />
    </span>
  );
}

function Section({ title, right, children, className }: { title: string; right?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cx("min-w-0 rounded-md border border-line bg-surface", className)}>
      <header className="flex min-h-11 items-center justify-between gap-2 border-b border-line px-4 py-2">
        <h2 className="text-[13.5px] font-semibold">{title}</h2>
        {right}
      </header>
      <div className="space-y-3 p-4">{children}</div>
    </section>
  );
}

/** Lista de palavras (etiquetas, selos): digite e Enter ou vírgula. */
function Words({ value, onChange, placeholder, max, label }: { value: string[]; onChange: (v: string[]) => void; placeholder: string; max: number; label: string }) {
  const [t, setT] = useState("");
  const add = (raw: string) => {
    const next = [...value];
    for (const w of raw.split(",").map((x) => x.trim()).filter(Boolean)) if (!next.includes(w) && next.length < max) next.push(w);
    onChange(next);
    setT("");
  };
  return (
    <div>
      <input value={t} onChange={(e) => (e.target.value.endsWith(",") ? add(e.target.value) : setT(e.target.value))} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(t); } }}
        onBlur={() => t.trim() && add(t)} placeholder={placeholder} aria-label={label} className={inputCls} />
      {value.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {value.map((w) => (
            <span key={w} className="inline-flex h-6 items-center gap-1 rounded-xs bg-surface-3 pl-2 pr-1 text-[12px]">
              {w}<button type="button" aria-label={`Tirar ${w}`} onClick={() => onChange(value.filter((x) => x !== w))} className="text-fg-3 hover:text-fg"><X size={12} /></button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- variantes ----------
const live = (opts: Opt[]) => opts.filter((o) => o.name.trim() && o.values.length);
const rowKey = (r: { opt: Record<string, string> }, opts: Opt[]) => comboKey(live(opts).map((o) => r.opt[o.name] ?? ""));
const fits = (a: Record<string, string>, b: Record<string, string>) => Object.keys(a).every((k) => !(k in b) || a[k] === b[k]);
const newRow = (opt: Record<string, string>): Row => ({ id: null, opt, sku: "", priceCents: null, compareAtCents: null, stock: 0, stockWas: null, image: null, barcode: null });

/** Grade de variantes a partir das opções: reaproveita a linha que bate (mesmo id, preço, estoque); combinações removidas ficam de fora. */
function regen(opts: Opt[], prev: Row[], excluded: Record<string, string>[]): Row[] {
  const lo = live(opts);
  const names = lo.map((o) => o.name);
  if (!lo.length) return [prev.find((r) => r.id) ?? prev[0] ?? newRow({})].map((r) => ({ ...r, opt: {} }));
  const list = combos(lo).map((vals) => Object.fromEntries(names.map((n, i) => [n, vals[i]])) as Record<string, string>)
    .filter((c) => !excluded.some((x) => Object.keys(x).length && fits(x, c) && Object.keys(x).every((k) => k in c)));
  const used = new Set<Row>();
  const out: (Row | null)[] = list.map((c) => {
    const exact = prev.find((r) => !used.has(r) && names.every((n) => r.opt[n] === c[n]) && Object.keys(r.opt).every((k) => k in c));
    if (exact) used.add(exact);
    return exact ? { ...exact, opt: c } : null;
  });
  // Opção nova ou opção tirada: a linha antiga vai para a primeira combinação compatível.
  return out.map((r, i) => {
    if (r) return r;
    const c = list[i];
    const near = prev.find((x) => !used.has(x) && fits(x.opt, c));
    if (near) {
      used.add(near);
      return { ...near, opt: c };
    }
    return newRow(c);
  });
}

function toRows(input: ProductInput): Row[] {
  const lo = input.options;
  return input.variants.map(({ values, ...v }) => ({ ...v, opt: Object.fromEntries(lo.map((o, i) => [o.name, values[i] ?? ""])) }));
}

const SUGGEST = ["Cor", "Tamanho", "Estilo", "Material", "Modelo"];

export function ProductEditor({ initial, collections, types, base, storeUrl, soldIds, saved, canEdit }: {
  initial: ProductInput; collections: Col[]; types: string[]; base: string; storeUrl: string; soldIds: string[]; saved: boolean; canEdit: boolean;
}) {
  const router = useRouter();
  const stepUp = useStepUp();
  const draftKey = `bos-produto:${initial.id ?? "novo"}`;
  const [f, setF] = useState<ProductInput>(initial);
  const [rows, setRows] = useState<Row[]>(() => toRows(initial));
  const [excluded, setExcluded] = useState<Record<string, string>[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(saved ? { ok: true, text: "Produto salvo. A loja atualiza em até 1 minuto." } : null);
  const [busy, start] = useTransition();
  const [up, setUp] = useState<string | null>(null);
  const [urlIn, setUrlIn] = useState("");
  const [confirmDel, setConfirmDel] = useState(false);
  const [bulk, setBulk] = useState<{ price: number | null; compare: number | null; stock: string }>({ price: null, compare: null, stock: "" });
  const fileRef = useRef<HTMLInputElement>(null);
  const set = <K extends keyof ProductInput>(k: K, v: ProductInput[K]) => setF((x) => ({ ...x, [k]: v }));
  const sold = useMemo(() => new Set(soldIds), [soldIds]);

  // Volta da confirmação do autenticador: restaura o que estava sendo editado.
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(draftKey);
      if (!raw) return;
      sessionStorage.removeItem(draftKey);
      const d = JSON.parse(raw) as { f: ProductInput; rows: Row[]; excluded: Record<string, string>[] };
      setF(d.f);
      setRows(d.rows);
      setExcluded(d.excluded);
      setMsg({ ok: true, text: "Código confirmado. Confira e salve de novo." });
    } catch {}
  }, [draftKey]);

  const opts = f.options;
  const lo = live(opts);
  const colorOpt = lo.find((o) => isColorOption(o.name));
  const snapshot = JSON.stringify({ f, rows });
  const [clean] = useState(snapshot);
  const dirty = snapshot !== clean;
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  // ---------- opções ----------
  /** Muda as opções e refaz a grade. rename: troca nomes/valores nas linhas antes (mantém as variantes). */
  const changeOptions = (next: Opt[], rename?: (o: Record<string, string>) => Record<string, string>) => {
    const prev = rename ? rows.map((r) => ({ ...r, opt: rename(r.opt) })) : rows;
    const ex = rename ? excluded.map(rename) : excluded;
    setF((x) => ({ ...x, options: next }));
    setExcluded(ex);
    setRows(regen(next, prev, ex));
    setSel(new Set());
  };
  const renameOption = (i: number, name: string) => {
    const old = opts[i].name;
    changeOptions(opts.map((o, j) => (j === i ? { ...o, name } : o)), (m) => {
      if (!(old in m)) return m;
      const { [old]: v, ...rest } = m;
      return { ...rest, [name]: v };
    });
  };
  const addValues = (i: number, raw: string) => {
    const o = opts[i];
    const vals = [...o.values];
    for (const v of raw.split(",").map((x) => x.trim()).filter(Boolean)) if (!vals.some((x) => x.value.toLowerCase() === v.toLowerCase())) vals.push({ value: v, hex: isColorOption(o.name) ? "#000000" : null });
    changeOptions(opts.map((x, j) => (j === i ? { ...x, values: vals } : x)));
  };
  const renameValue = (i: number, vi: number, value: string) => {
    const o = opts[i];
    const old = o.values[vi].value;
    changeOptions(opts.map((x, j) => (j === i ? { ...x, values: x.values.map((v, k) => (k === vi ? { ...v, value } : v)) } : x)), (m) => (m[o.name] === old ? { ...m, [o.name]: value } : m));
  };
  const setHex = (i: number, vi: number, hex: string) => setF((x) => ({ ...x, options: x.options.map((o, j) => (j === i ? { ...o, values: o.values.map((v, k) => (k === vi ? { ...v, hex } : v)) } : o)) }));
  const removeValue = (i: number, vi: number) => changeOptions(opts.map((x, j) => (j === i ? { ...x, values: x.values.filter((_, k) => k !== vi) } : x)));
  const removeOption = (i: number) => {
    const name = opts[i].name;
    changeOptions(opts.filter((_, j) => j !== i), (m) => {
      const { [name]: _drop, ...rest } = m;
      return rest;
    });
  };
  const addOption = () => {
    const used = new Set(opts.map((o) => o.name.toLowerCase()));
    setF((x) => ({ ...x, options: [...x.options, { name: SUGGEST.find((n) => !used.has(n.toLowerCase())) ?? "", values: [] }] }));
  };

  // ---------- variantes ----------
  const keyOf = (r: Row) => rowKey(r, opts);
  const patchRow = (k: string, p: Partial<Row>) => setRows((rs) => rs.map((r) => (keyOf(r) === k ? { ...r, ...p } : r)));
  const removeRow = (r: Row) => {
    const ex = [...excluded, r.opt];
    setExcluded(ex);
    setRows(regen(opts, rows, ex));
  };
  const target = sel.size ? rows.filter((r) => sel.has(keyOf(r))) : rows;
  const applyBulk = () => {
    const keys = new Set(target.map(keyOf));
    const stock = bulk.stock === "" ? null : Math.min(9999, Number(bulk.stock));
    setRows((rs) => rs.map((r) => (keys.has(keyOf(r)) ? {
      ...r,
      ...(bulk.price != null ? { priceCents: bulk.price === f.priceCents ? null : bulk.price } : {}),
      ...(bulk.compare != null ? { compareAtCents: bulk.compare || null } : {}),
      ...(stock != null ? { stock } : {}),
    } : r)));
    setBulk({ price: null, compare: null, stock: "" });
  };
  const pickBy = (name: string, value: string) => setSel(new Set(rows.filter((r) => r.opt[name] === value).map(keyOf)));
  const totalStock = rows.reduce((n, r) => n + r.stock, 0);

  // ---------- mídia ----------
  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    const list = [...files];
    const got: ProductInput["images"] = [];
    for (let i = 0; i < list.length; i++) {
      setUp(`Enviando ${i + 1} de ${list.length}…`);
      const fd = new FormData();
      fd.append("file", list[i]);
      const r = await fetch("/loja/midia/upload", { method: "POST", body: fd }).then((x) => x.json()).catch(() => ({ ok: false, error: "Falha de conexão." }));
      if (!r.ok) {
        setMsg({ ok: false, text: `${list[i].name}: ${r.error}` });
        break;
      }
      got.push({ url: r.url, alt: f.name || list[i].name.replace(/\.[a-z0-9]+$/i, ""), color: null });
    }
    setF((x) => ({ ...x, images: [...x.images, ...got] }));
    setUp(null);
    if (fileRef.current) fileRef.current.value = "";
  };
  const fromUrl = async () => {
    const u = urlIn.trim();
    if (!u) return;
    setUp("Buscando a imagem…");
    const r = await fetch("/loja/midia/upload", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: u }) }).then((x) => x.json()).catch(() => ({ ok: false, error: "Falha de conexão." }));
    setUp(null);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setF((x) => ({ ...x, images: [...x.images, { url: r.url, alt: x.name, color: null }] }));
    setUrlIn("");
  };
  const moveImg = (i: number, d: -1 | 1) => setF((x) => {
    const im = [...x.images];
    const j = i + d;
    if (j < 0 || j >= im.length) return x;
    [im[i], im[j]] = [im[j], im[i]];
    return { ...x, images: im };
  });
  const removeImg = (i: number) => {
    const url = f.images[i].url;
    setF((x) => ({ ...x, images: x.images.filter((_, k) => k !== i) }));
    setRows((rs) => rs.map((r) => (r.image === url ? { ...r, image: null } : r)));
  };

  // ---------- salvar ----------
  const payload = (): ProductInput => ({
    ...f,
    options: lo,
    variants: rows.map(({ opt, ...r }) => ({ ...r, values: lo.map((o) => opt[o.name] ?? "") })),
  });
  const save = () => {
    setMsg(null);
    const emptyOpt = opts.find((o) => o.name.trim() && !o.values.length) ?? opts.find((o) => !o.name.trim());
    if (emptyOpt) return setMsg({ ok: false, text: emptyOpt.name.trim() ? `A opção ${emptyOpt.name} está sem valores. Adicione valores ou tire a opção.` : "Dê nome à opção nova ou tire ela." });
    start(async () => {
      const r = await saveProductAction(payload());
      if (!r.ok && r.stepUp) {
        try { sessionStorage.setItem(draftKey, JSON.stringify({ f, rows, excluded })); } catch {}
      }
      if (stepUp(r)) return;
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      const extra = r.data!.archivedVariants ? ` ${r.data!.archivedVariants} variante(s) já vendida(s) ficaram arquivadas.` : "";
      setMsg({ ok: true, text: `Produto salvo.${extra}` });
      router.replace(`/loja/produtos/${encodeURIComponent(r.data!.id)}?salvo=${Date.now()}`, { scroll: false });
    });
  };
  const duplicate = () => start(async () => {
    const r = await duplicateProductAction(initial.id!);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    router.push(`/loja/produtos/${encodeURIComponent(r.data!.id)}?salvo=${Date.now()}`);
  });
  const remove = () => start(async () => {
    const r = await removeProductAction(initial.id!);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    if (r.data!.result === "deleted") router.push("/loja/produtos");
    else {
      setConfirmDel(false);
      router.replace(`/loja/produtos/${encodeURIComponent(initial.id!)}?salvo=${Date.now()}`);
      router.refresh();
    }
  });

  const m = margin(f.priceCents, f.costCents);
  const slugShown = f.slug || slugify(f.name) || "endereco-do-produto";
  const seoTitle = f.seoTitle || f.name || "Título do produto";
  const seoDesc = f.seoDescription || f.description.slice(0, 160) || "Descrição que aparece no Google.";
  const colName = new Map(collections.map((c) => [c.slug, c.name]));
  const ro = !canEdit;

  return (
    <div className="p-4 pb-28 md:p-6 md:pb-6">
      {/* Topo */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Link href="/loja/produtos" aria-label="Voltar para produtos" className="grid h-8 w-8 shrink-0 place-items-center rounded-sm border border-line-strong hover:bg-surface-2"><ChevronLeft size={16} /></Link>
          <h1 className="min-w-0 truncate text-[18px] font-semibold tracking-tight">{initial.id ? initial.name : "Adicionar produto"}</h1>
          {initial.id && <Chip tone={PSTATUS[initial.status].tone}>{PSTATUS[initial.status].label}</Chip>}
        </div>
        <div className="flex flex-wrap items-center gap-2 max-md:w-full">
          {initial.id && storeUrl && initial.status === "active" && <a href={`${storeUrl}/produto/${initial.slug}`} target="_blank" rel="noreferrer" className="eyebrow hover:text-fg">ver na loja ↗</a>}
          {initial.id && canEdit && <Button onClick={duplicate} disabled={busy}>Duplicar</Button>}
          {canEdit && <Button variant="primary" onClick={save} disabled={busy || !!up} className="max-md:hidden">{busy ? "Salvando…" : "Salvar"}</Button>}
        </div>
      </div>
      {msg && <p role="status" className={cx("mb-3 rounded-sm border px-3 py-2", msg.ok ? "border-line bg-surface-2 text-fg-2" : "border-danger/40 bg-danger-soft text-danger")}>{msg.text}</p>}

      <fieldset disabled={ro || busy} className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid min-w-0 content-start gap-4">
          <Section title="Título e descrição">
            <Field label="Título"><input value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Camiseta Dri-Fit BORA" className={inputCls} /></Field>
            <Field label="Subtítulo" hint="Linha curta acima do título na loja (ex.: Volta 18K · Algodão)."><input value={f.subtitle} onChange={(e) => set("subtitle", e.target.value)} className={inputCls} /></Field>
            <Field label="Descrição"><textarea value={f.description} onChange={(e) => set("description", e.target.value)} rows={5} className={cx(inputCls, "!h-auto py-2 leading-relaxed")} /></Field>
          </Section>

          <Section title="Mídia" right={<span className="mono text-[11px] text-fg-3">{f.images.length} foto{f.images.length === 1 ? "" : "s"}</span>}>
            {f.images.length > 0 && (
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {f.images.map((im, i) => {
                  const src = photoSrc(im.url, base, true);
                  return (
                    <li key={im.url} className="min-w-0 rounded-sm border border-line bg-bg p-1.5">
                      <div className="relative aspect-square overflow-hidden rounded-xs bg-surface-3">
                        {src ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={src} alt={im.alt} className="h-full w-full object-cover" />
                        ) : <span className="mono absolute inset-0 grid place-items-center break-all p-2 text-center text-[10px] text-fg-3">{im.url}</span>}
                        {i === 0 && <span className="absolute left-1 top-1"><Chip tone="signal">capa</Chip></span>}
                      </div>
                      <input value={im.alt} onChange={(e) => set("images", f.images.map((x, k) => (k === i ? { ...x, alt: e.target.value } : x)))} placeholder="Texto alternativo" aria-label="Texto alternativo" className={cx(inputCls, "mt-1.5 !h-8 text-[12px]")} />
                      {colorOpt && (
                        <select value={im.color ?? ""} onChange={(e) => set("images", f.images.map((x, k) => (k === i ? { ...x, color: e.target.value || null } : x)))} aria-label="Cor da foto" className={cx(inputCls, "mt-1 !h-8 text-[12px]")}>
                          <option value="">Todas as cores</option>
                          {colorOpt.values.map((v) => <option key={v.value} value={v.value}>{v.value}</option>)}
                        </select>
                      )}
                      <div className="mt-1 flex items-center justify-between">
                        <span className="flex">
                          <button type="button" aria-label="Mover para a esquerda" disabled={i === 0} onClick={() => moveImg(i, -1)} className="grid h-8 w-8 place-items-center text-fg-3 hover:text-fg disabled:opacity-30"><ArrowLeft size={14} /></button>
                          <button type="button" aria-label="Mover para a direita" disabled={i === f.images.length - 1} onClick={() => moveImg(i, 1)} className="grid h-8 w-8 place-items-center text-fg-3 hover:text-fg disabled:opacity-30"><ArrowRight size={14} /></button>
                        </span>
                        <button type="button" aria-label="Tirar foto" onClick={() => removeImg(i)} className="grid h-8 w-8 place-items-center text-fg-3 hover:text-danger"><Trash2 size={14} /></button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" multiple className="hidden" onChange={(e) => upload(e.target.files)} aria-label="Enviar fotos" data-testid="upload" />
              <Button type="button" onClick={() => fileRef.current?.click()} disabled={!!up}><ImagePlus size={14} />Enviar fotos</Button>
              <span className="flex min-w-0 flex-1 items-center gap-1.5 max-sm:basis-full">
                <input value={urlIn} onChange={(e) => setUrlIn(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); fromUrl(); } }} placeholder="ou cole um endereço https://" aria-label="Endereço da imagem" className={cx(inputCls, "min-w-0")} />
                <Button type="button" onClick={fromUrl} disabled={!!up || !urlIn.trim()}><Link2 size={14} />Adicionar</Button>
              </span>
            </div>
            <p className="text-[11.5px] text-fg-3">{up ?? "JPG, PNG, WebP, AVIF ou GIF até 5 MB. A primeira é a capa. Ligue a foto a uma cor para ela aparecer quando o cliente escolhe a cor."}</p>
          </Section>

          <Section title="Preço">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Preço"><Money label="Preço" cents={f.priceCents || null} onChange={(c) => set("priceCents", c ?? 0)} placeholder="0,00" /></Field>
              <Field label="Preço comparativo" hint="O preço “de”, riscado na loja."><Money label="Preço comparativo" cents={f.compareAtCents} onChange={(c) => set("compareAtCents", c || null)} placeholder="0,00" /></Field>
              <Field label="Custo por item" hint="Não aparece para o cliente."><Money label="Custo por item" cents={f.costCents} onChange={(c) => set("costCents", c)} placeholder="0,00" /></Field>
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-fg-2">
              <span>Margem <span className="num text-fg">{m ? `${m.pct.toFixed(1).replace(".", ",")}%` : "—"}</span></span>
              <span>Lucro <span className={cx("num", m && m.profit < 0 ? "text-danger" : "text-fg")}>{m ? brl(m.profit) : "—"}</span></span>
              {f.compareAtCents != null && f.compareAtCents <= f.priceCents && <span className="text-danger">O preço comparativo precisa ser maior que o preço.</span>}
            </div>
          </Section>

          {/* Opções */}
          <Section title="Variantes" right={opts.length < MAX_OPTIONS && canEdit ? <Button type="button" variant="ghost" onClick={addOption}><Plus size={14} />{opts.length ? "Outra opção" : "Adicionar opção"}</Button> : null}>
            {!opts.length && <p className="text-fg-3">Sem opções, o produto tem uma variante só. Adicione opções (Cor, Tamanho, Estilo, Material…) para vender combinações, cada uma com preço, SKU, estoque e foto.</p>}
            {opts.map((o, i) => (
              <OptionBox key={i} o={o} onName={(n) => renameOption(i, n)} onAdd={(v) => addValues(i, v)} onRename={(vi, v) => renameValue(i, vi, v)} onHex={(vi, h) => setHex(i, vi, h)}
                onRemoveValue={(vi) => removeValue(i, vi)} onRemove={() => removeOption(i)} taken={opts.filter((_, j) => j !== i).map((x) => x.name.toLowerCase())} />
            ))}

            {lo.length > 0 ? (
              <>
                {/* Edição em massa */}
                <div className="rounded-sm border border-line bg-bg p-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="eyebrow mr-1">Selecionar</span>
                    <button type="button" onClick={() => setSel(new Set(sel.size === rows.length ? [] : rows.map(keyOf)))} className="mono h-7 rounded-xs border border-line-strong px-2 text-[11px] hover:bg-surface-2">{sel.size === rows.length ? "nenhuma" : "todas"}</button>
                    {lo.flatMap((o) => o.values.map((v) => (
                      <button key={`${o.name}:${v.value}`} type="button" onClick={() => pickBy(o.name, v.value)} className="h-7 rounded-xs border border-line px-2 text-[12px] text-fg-2 hover:bg-surface-2">{v.value}</button>
                    )))}
                  </div>
                  <div className="mt-2 grid grid-cols-2 items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
                    <Field label="Preço"><Money label="Preço para as selecionadas" cents={bulk.price} onChange={(c) => setBulk((b) => ({ ...b, price: c }))} placeholder={fmt(f.priceCents)} /></Field>
                    <Field label="Preço comparativo"><Money label="Preço comparativo para as selecionadas" cents={bulk.compare} onChange={(c) => setBulk((b) => ({ ...b, compare: c }))} /></Field>
                    <Field label="Estoque"><input value={bulk.stock} onChange={(e) => setBulk((b) => ({ ...b, stock: e.target.value.replace(/\D/g, "").slice(0, 4) }))} inputMode="numeric" aria-label="Estoque para as selecionadas" className={cx(inputCls, "num text-right")} /></Field>
                    <Button type="button" variant="primary" onClick={applyBulk} disabled={bulk.price == null && bulk.compare == null && bulk.stock === ""}>Aplicar em {sel.size ? sel.size : "todas"}</Button>
                  </div>
                </div>

                <div className="-mx-4 overflow-x-auto border-y border-line md:mx-0 md:rounded-sm md:border">
                  <table className="w-full min-w-[720px]">
                    <thead>
                      <tr className="text-left">
                        <th className="eyebrow h-8 w-8 border-b border-line px-3 font-normal"><input type="checkbox" aria-label="Selecionar todas" checked={sel.size === rows.length && rows.length > 0} onChange={(e) => setSel(new Set(e.target.checked ? rows.map(keyOf) : []))} /></th>
                        <th className="eyebrow h-8 border-b border-line px-2 font-normal">Variante</th>
                        <th className="eyebrow h-8 w-28 border-b border-line px-2 font-normal">Preço</th>
                        <th className="eyebrow h-8 w-28 border-b border-line px-2 font-normal">Preço “de”</th>
                        <th className="eyebrow h-8 w-36 border-b border-line px-2 font-normal">SKU</th>
                        <th className="eyebrow h-8 w-20 border-b border-line px-2 text-right font-normal">Estoque</th>
                        <th className="h-8 w-10 border-b border-line" />
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => {
                        const k = keyOf(r);
                        const values = lo.map((o) => r.opt[o.name] ?? "");
                        return (
                          <tr key={k} className={cx("align-middle", sel.has(k) && "bg-surface-2")}>
                            <td className="border-b border-line px-3"><input type="checkbox" aria-label={`Selecionar ${valuesLabel(values, lo)}`} checked={sel.has(k)} onChange={(e) => setSel((s) => { const n = new Set(s); if (e.target.checked) n.add(k); else n.delete(k); return n; })} /></td>
                            <td className="border-b border-line px-2 py-1.5">
                              <span className="flex min-w-0 items-center gap-2">
                                <VariantPhoto value={r.image} images={f.images} base={base} onChange={(u) => patchRow(k, { image: u })} />
                                <span className="min-w-0">
                                  <span className="block truncate font-medium">{valuesLabel(values, lo)}</span>
                                  {(!r.id || sold.has(r.id)) && <span className="mono block text-[10.5px] text-fg-3">{r.id ? "já vendida" : "nova"}</span>}
                                </span>
                              </span>
                            </td>
                            <td className="border-b border-line px-2"><Money label="Preço da variante" cents={r.priceCents} onChange={(c) => patchRow(k, { priceCents: c })} placeholder={fmt(f.priceCents)} /></td>
                            <td className="border-b border-line px-2"><Money label="Preço comparativo da variante" cents={r.compareAtCents} onChange={(c) => patchRow(k, { compareAtCents: c || null })} /></td>
                            <td className="border-b border-line px-2"><input value={r.sku} onChange={(e) => patchRow(k, { sku: e.target.value.toUpperCase().replace(/\s/g, "") })} placeholder="automático" aria-label="SKU" className={cx(inputCls, "mono text-[12px]")} /></td>
                            <td className="border-b border-line px-2"><input value={String(r.stock)} onChange={(e) => patchRow(k, { stock: Math.min(9999, Number(e.target.value.replace(/\D/g, "") || 0)) })} inputMode="numeric" aria-label="Estoque" className={cx(inputCls, "num text-right", r.stock === 0 && "text-danger")} /></td>
                            <td className="border-b border-line pr-2 text-right">
                              <button type="button" aria-label="Remover variante" title={r.id && sold.has(r.id) ? "Já vendida: sai da loja e fica arquivada" : "Remover combinação"} onClick={() => removeRow(r)} disabled={rows.length <= 1} className="grid h-8 w-8 place-items-center text-fg-3 hover:text-danger disabled:opacity-30"><Trash2 size={14} /></button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="flex flex-wrap items-center gap-x-3 text-[12px] text-fg-3">
                  <span>{rows.length} variante{rows.length === 1 ? "" : "s"} · {totalStock} em estoque. Preço vazio = preço do produto. SKU vazio = gerado sozinho.</span>
                  {excluded.length > 0 && <button type="button" onClick={() => { setExcluded([]); setRows(regen(opts, rows, [])); }} className="underline hover:text-fg">trazer de volta as combinações removidas ({excluded.length})</button>}
                </p>
              </>
            ) : (
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="SKU" hint="Vazio = gerado sozinho."><input value={rows[0]?.sku ?? ""} onChange={(e) => setRows((rs) => rs.map((r, i) => (i ? r : { ...r, sku: e.target.value.toUpperCase().replace(/\s/g, "") })))} className={cx(inputCls, "mono")} /></Field>
                <Field label="Código de barras"><input value={rows[0]?.barcode ?? ""} onChange={(e) => setRows((rs) => rs.map((r, i) => (i ? r : { ...r, barcode: e.target.value || null })))} className={cx(inputCls, "mono")} /></Field>
                <Field label="Estoque"><input value={String(rows[0]?.stock ?? 0)} onChange={(e) => setRows((rs) => rs.map((r, i) => (i ? r : { ...r, stock: Math.min(9999, Number(e.target.value.replace(/\D/g, "") || 0)) })))} inputMode="numeric" className={cx(inputCls, "num text-right")} /></Field>
              </div>
            )}
          </Section>

          <Section title="Detalhes na página do produto">
            <Field label="Destaques" hint="Um por linha (até 8). Aparecem com ✓ abaixo da descrição.">
              <textarea value={f.highlights.join("\n")} onChange={(e) => set("highlights", e.target.value.split("\n").slice(0, 8))} onBlur={() => set("highlights", f.highlights.map((x) => x.trim()).filter(Boolean))} rows={3} className={cx(inputCls, "!h-auto py-2")} />
            </Field>
            <div>
              <span className="eyebrow mb-1.5 block">Detalhes (ficha técnica)</span>
              <div className="space-y-1.5">
                {f.details.map((d, i) => (
                  <div key={i} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] gap-1.5">
                    <input value={d.label} onChange={(e) => set("details", f.details.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)))} placeholder="Tecido" aria-label="Nome do detalhe" className={inputCls} />
                    <input value={d.value} onChange={(e) => set("details", f.details.map((x, k) => (k === i ? { ...x, value: e.target.value } : x)))} placeholder="Algodão" aria-label="Valor do detalhe" className={inputCls} />
                    <button type="button" aria-label="Tirar detalhe" onClick={() => set("details", f.details.filter((_, k) => k !== i))} className="grid h-11 w-8 place-items-center text-fg-3 hover:text-danger md:h-8"><X size={14} /></button>
                  </div>
                ))}
                {f.details.length < 12 && <Button type="button" variant="ghost" onClick={() => set("details", [...f.details, { label: "", value: "" }])}><Plus size={14} />Adicionar detalhe</Button>}
              </div>
            </div>
            <Field label="Cuidados"><textarea value={f.care} onChange={(e) => set("care", e.target.value)} rows={2} className={cx(inputCls, "!h-auto py-2")} /></Field>
          </Section>

          <Section title="Mecanismos de pesquisa (SEO)">
            <div className="rounded-sm border border-line bg-bg p-3">
              <p className="truncate text-[12px] text-fg-3">{(storeUrl || "https://loja").replace(/^https?:\/\//, "")} › produto › {slugShown}</p>
              <p className="mt-0.5 truncate text-[16px] text-active">{seoTitle}</p>
              <p className="mt-0.5 line-clamp-2 text-[12.5px] text-fg-2">{seoDesc}</p>
            </div>
            <Field label={`Título da página · ${f.seoTitle.length}/70`} hint="Vazio = título do produto."><input value={f.seoTitle} maxLength={70} onChange={(e) => set("seoTitle", e.target.value)} placeholder={f.name} className={inputCls} /></Field>
            <Field label={`Descrição · ${f.seoDescription.length}/320`} hint="Vazio = começo da descrição."><textarea value={f.seoDescription} maxLength={320} onChange={(e) => set("seoDescription", e.target.value)} rows={2} className={cx(inputCls, "!h-auto py-2")} /></Field>
            <Field label="Endereço (slug)" hint={`Endereço na loja: /produto/${slugShown}. Trocar o endereço de um produto já divulgado quebra os links antigos.`}>
              <input value={f.slug} onChange={(e) => set("slug", e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-{2,}/g, "-"))} placeholder={slugify(f.name) || "gerado-do-titulo"} className={cx(inputCls, "mono")} />
            </Field>
          </Section>
        </div>

        {/* Coluna da direita */}
        <div className="grid min-w-0 content-start gap-4">
          <Section title="Status">
            <select value={f.status} onChange={(e) => set("status", e.target.value as CStatus)} aria-label="Status" className={inputCls}>
              <option value="active">Ativo · aparece na loja</option>
              <option value="draft">Rascunho · oculto</option>
              <option value="archived">Arquivado · oculto</option>
            </select>
            <p className="text-[11.5px] text-fg-3">Rascunho e Arquivado não aparecem na loja nem podem ser comprados.</p>
          </Section>

          <Section title="Organização do produto">
            <Field label="Tipo de produto" hint="Ex.: Camiseta, Regata, Boné.">
              <input value={f.productType} onChange={(e) => set("productType", e.target.value)} list="tipos" className={inputCls} />
              <datalist id="tipos">{types.map((t) => <option key={t} value={t} />)}</datalist>
            </Field>
            <div>
              <span className="eyebrow mb-1.5 block">Coleções</span>
              <ul className="max-h-60 overflow-y-auto rounded-sm border border-line-strong bg-bg py-1">
                {collections.map((c) => {
                  const on = f.collections.includes(c.slug);
                  const main = f.collections[0] === c.slug;
                  return (
                    <li key={c.slug} className="flex items-center gap-2 px-2.5 py-1 hover:bg-surface-2">
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-0.5">
                        <input type="checkbox" checked={on} onChange={(e) => set("collections", e.target.checked ? [...f.collections, c.slug] : f.collections.filter((x) => x !== c.slug))} />
                        <span className="min-w-0 truncate">{c.name}</span>
                      </label>
                      {main ? <Chip tone="outline">principal</Chip> : on ? (
                        <button type="button" onClick={() => set("collections", [c.slug, ...f.collections.filter((x) => x !== c.slug)])} title="Tornar a coleção principal" className="text-fg-3 hover:text-fg"><Star size={13} /></button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
              <p className="mt-1 text-[11.5px] text-fg-3">{f.collections.length ? `Principal: ${colName.get(f.collections[0]) ?? f.collections[0]} (trilha e guia de medidas na loja). ★ troca a principal.` : "Escolha pelo menos uma. A primeira marcada é a principal."} <Link href="/loja/colecoes" className="underline hover:text-fg">Coleções</Link></p>
            </div>
            <Field label="Etiquetas" hint="Para busca e descontos. Enter ou vírgula separa."><Words value={f.tags} onChange={(v) => set("tags", v)} placeholder="corrida, algodao" max={30} label="Etiquetas" /></Field>
            <Field label="Selos na foto" hint="Até 4. O primeiro sai em verde (ex.: Pré-venda, Lançamento)."><Words value={f.badges} onChange={(v) => set("badges", v)} placeholder="Lançamento" max={4} label="Selos" /></Field>
            <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" checked={f.featured} onChange={(e) => set("featured", e.target.checked)} /><span>Destaque (aparece primeiro nas listas)</span></label>
          </Section>

          {initial.id && canEdit && (
            <Section title="Excluir">
              {!confirmDel ? (
                <Button type="button" variant="danger" onClick={() => setConfirmDel(true)}><Trash2 size={14} />Excluir produto</Button>
              ) : (
                <div className="space-y-2">
                  <p className="text-fg-2">{soldIds.length ? "Este produto já foi vendido: ele vai para Arquivados (os pedidos continuam apontando para ele)." : "O produto sai do cadastro. Não dá para desfazer."}</p>
                  <div className="flex gap-2">
                    <Button type="button" variant="danger" onClick={remove} disabled={busy}>{soldIds.length ? "Arquivar" : "Excluir de vez"}</Button>
                    <Button type="button" onClick={() => setConfirmDel(false)}>Cancelar</Button>
                  </div>
                </div>
              )}
            </Section>
          )}
        </div>
      </fieldset>

      {/* Barra de salvar */}
      {canEdit && (
        <div className={cx("fixed inset-x-0 bottom-[calc(56px+env(safe-area-inset-bottom))] z-30 border-t border-line bg-surface/95 px-4 py-2.5 backdrop-blur md:static md:mt-4 md:rounded-md md:border md:bg-surface", !dirty && "md:hidden")}>
          <div className="flex items-center justify-between gap-3">
            <span className="min-w-0 truncate text-[12px] text-fg-3">{dirty ? "Alterações não salvas" : "Tudo salvo"}</span>
            <Button variant="primary" onClick={save} disabled={busy || !!up} className="shrink-0">{busy ? "Salvando…" : "Salvar"}</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function OptionBox({ o, onName, onAdd, onRename, onHex, onRemoveValue, onRemove, taken }: {
  o: Opt; onName: (n: string) => void; onAdd: (v: string) => void; onRename: (vi: number, v: string) => void; onHex: (vi: number, h: string) => void;
  onRemoveValue: (vi: number) => void; onRemove: () => void; taken: string[];
}) {
  const [name, setName] = useState(o.name);
  const [t, setT] = useState("");
  useEffect(() => setName(o.name), [o.name]);
  const color = isColorOption(o.name);
  const commitName = () => {
    const n = name.trim();
    if (!n || taken.includes(n.toLowerCase())) return setName(o.name);
    if (n !== o.name) onName(n);
  };
  return (
    <div className="rounded-sm border border-line bg-bg p-3">
      <div className="flex items-end gap-2">
        <Field label="Nome da opção" className="min-w-0 flex-1">
          <input value={name} onChange={(e) => setName(e.target.value)} onBlur={commitName} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), commitName())} list="opcoes" placeholder="Cor, Tamanho, Estilo…" className={inputCls} />
          <datalist id="opcoes">{SUGGEST.filter((s) => !taken.includes(s.toLowerCase())).map((s) => <option key={s} value={s} />)}</datalist>
        </Field>
        <Button type="button" variant="ghost" onClick={onRemove} aria-label={`Tirar a opção ${o.name}`}><Trash2 size={14} /></Button>
      </div>
      <span className="eyebrow mb-1.5 mt-3 block">Valores{isSizeOption(o.name) ? " (na ordem em que aparecem na loja)" : ""}</span>
      <div className="flex flex-wrap gap-1.5">
        {o.values.map((v, vi) => (
          <ValueChip key={`${vi}:${v.value}`} v={v} color={color} onRename={(nv) => onRename(vi, nv)} onHex={(h) => onHex(vi, h)} onRemove={() => onRemoveValue(vi)} others={o.values.filter((_, k) => k !== vi).map((x) => x.value.toLowerCase())} />
        ))}
        <input value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); if (t.trim()) { onAdd(t); setT(""); } } }}
          onBlur={() => { if (t.trim()) { onAdd(t); setT(""); } }}
          placeholder={o.values.length ? "Outro valor" : color ? "Preto, Branco…" : isSizeOption(o.name) ? "P, M, G…" : "Valores (Enter ou vírgula)"} aria-label={`Novo valor de ${o.name || "opção"}`} className={cx(inputCls, "!w-44 max-sm:!w-full")} />
      </div>
    </div>
  );
}

function ValueChip({ v, color, onRename, onHex, onRemove, others }: { v: COptionLike; color: boolean; onRename: (v: string) => void; onHex: (h: string) => void; onRemove: () => void; others: string[] }) {
  const [t, setT] = useState(v.value);
  const commit = () => {
    const n = t.trim();
    if (!n || others.includes(n.toLowerCase())) return setT(v.value);
    if (n !== v.value) onRename(n);
  };
  return (
    <span className="inline-flex h-11 items-center gap-1 rounded-[10px] border border-line-strong bg-surface pl-1.5 pr-1 md:h-8 md:rounded-sm">
      {color && <input type="color" value={v.hex || "#000000"} onChange={(e) => onHex(e.target.value)} aria-label={`Código da cor ${v.value}`} className="h-6 w-6 cursor-pointer rounded-xs border-0 bg-transparent p-0" />}
      <input value={t} onChange={(e) => setT(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), commit())} aria-label="Valor" className="w-[calc(var(--w)*1ch)] min-w-[3ch] max-w-[18ch] bg-transparent text-[13px] outline-none" style={{ ["--w" as string]: Math.max(3, t.length + 1) }} />
      <button type="button" onClick={onRemove} aria-label={`Tirar ${v.value}`} className="grid h-6 w-6 place-items-center text-fg-3 hover:text-danger"><X size={12} /></button>
    </span>
  );
}
type COptionLike = { value: string; hex?: string | null };

/** Foto da variante: escolhe entre as fotos do produto. */
function VariantPhoto({ value, images, base, onChange }: { value: string | null; images: ProductInput["images"]; base: string; onChange: (u: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const src = photoSrc(value, base, true);
  return (
    <span className="relative shrink-0">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-label="Foto da variante" title="Foto da variante" className="block rounded-xs focus:outline focus:outline-1 focus:outline-active">
        {value && src ? <Thumb src={src} size={32} /> : <span className="grid h-8 w-8 place-items-center rounded-xs border border-dashed border-line-strong text-fg-3"><ImagePlus size={13} /></span>}
      </button>
      {open && (
        <span className="absolute left-0 top-9 z-20 grid w-56 grid-cols-4 gap-1 rounded-sm border border-line-strong bg-surface p-1.5 shadow-lg">
          <button type="button" onClick={() => { onChange(null); setOpen(false); }} className="grid aspect-square place-items-center rounded-xs border border-line text-[10px] text-fg-3 hover:bg-surface-2">sem</button>
          {images.map((im) => (
            <button key={im.url} type="button" onClick={() => { onChange(im.url); setOpen(false); }} className={cx("overflow-hidden rounded-xs border", im.url === value ? "border-signal" : "border-line")}>
              <Thumb src={photoSrc(im.url, base, true)} size={48} />
            </button>
          ))}
          {!images.length && <span className="col-span-3 p-1 text-[11px] text-fg-3">Envie fotos em Mídia.</span>}
        </span>
      )}
    </span>
  );
}
