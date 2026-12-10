import Link from "next/link";
import { Search } from "lucide-react";
import { requirePerm } from "@/lib/auth";
import { num } from "@/lib/format";
import { Chip, Empty, LinkButton, th, td, cx } from "@/components/ui";
import { photoBase, readCatalog } from "@/lib/loja/catalog";
import { photoSrc, PSTATUS, stockSummary, type CStatus } from "@/lib/loja/catalog-types";
import { brl } from "@/lib/loja/types";
import { LojaError, ModeChip } from "../parts";
import { CatalogTabs, Thumb } from "./CatalogTabs";

export const metadata = { title: "Loja · Produtos" };
type SP = Record<string, string | undefined>;

const TABS: { id: "" | CStatus; label: string }[] = [
  { id: "", label: "Todos" }, { id: "active", label: "Ativos" }, { id: "draft", label: "Rascunhos" }, { id: "archived", label: "Arquivados" },
];
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function href(sp: SP, patch: SP) {
  const n = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...sp, ...patch })) if (v) n.set(k, v);
  const q = n.toString();
  return q ? `?${q}` : "/loja/produtos";
}

const TONE = { danger: "text-danger", warning: "text-warning", ok: "text-fg-2" } as const;

export default async function Produtos({ searchParams }: { searchParams: Promise<SP> }) {
  const a = await requirePerm("loja.dashboard.read");
  const sp = await searchParams;
  let cat;
  try {
    cat = await readCatalog();
  } catch (e) {
    return <LojaError error={e} />;
  }
  const canEdit = a.perms.has("loja.catalog.manage");
  const base = photoBase();
  const colName = new Map(cat.collections.map((c) => [c.slug, c.name]));
  const q = fold(sp.q?.trim() ?? "");
  const matches = (p: (typeof cat.products)[number]) =>
    !q || fold([p.name, p.slug, p.productType ?? "", p.tags.join(" "), p.variants.map((v) => v.sku).join(" "), (p.collections ?? []).map((c) => colName.get(c) ?? c).join(" ")].join(" ")).includes(q);
  const searched = cat.products.filter(matches);
  const list = searched.filter((p) => !sp.s || p.status === sp.s);
  const count = (s: string) => (s ? searched.filter((p) => p.status === s).length : searched.length);

  return (
    <div className="p-4 md:p-6">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div className="max-md:w-full">
          <p className="eyebrow max-md:hidden">Loja · Catálogo</p>
          <h1 className="mt-1 text-[20px] font-semibold tracking-tight">Produtos</h1>
          <p className="mt-1 max-w-2xl text-fg-2">Cadastro da BORA Store: fotos, preço, opções (cor, tamanho, estilo…), variantes, estoque e coleções. Só produtos ativos aparecem na loja.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-md:w-full">
          <ModeChip mode={cat.mode} />
          {canEdit && <LinkButton variant="primary" href="/loja/produtos/novo" prefetch={false} className="max-md:flex-1">Adicionar produto</LinkButton>}
        </div>
      </div>
      <CatalogTabs on="produtos" />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="no-scrollbar -mx-4 flex gap-1 overflow-x-auto px-4 md:mx-0 md:px-0" role="tablist" aria-label="Status">
          {TABS.map((t) => {
            const on = (sp.s ?? "") === t.id;
            return (
              <Link key={t.id} role="tab" aria-selected={on} href={href(sp, { s: t.id || undefined })} scroll={false}
                className={cx("mono flex h-8 shrink-0 items-center gap-1.5 rounded-sm px-2.5 text-[11px] uppercase tracking-[0.06em]", on ? "bg-surface-3 text-fg" : "text-fg-3 hover:text-fg")}>
                {t.label}<span className="num text-fg-3">{count(t.id)}</span>
              </Link>
            );
          })}
        </div>
        <form className="relative w-full md:w-72" action="/loja/produtos">
          {sp.s && <input type="hidden" name="s" value={sp.s} />}
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-3" />
          <input name="q" defaultValue={sp.q ?? ""} placeholder="Buscar por nome, SKU, etiqueta, coleção" aria-label="Buscar produtos"
            className="h-11 w-full rounded-[10px] border border-line-strong bg-bg pl-8 pr-2.5 text-[13px] outline-none placeholder:text-fg-3 focus:border-active md:h-8 md:rounded-sm" />
        </form>
      </div>

      <section className="mt-2 rounded-md border border-line bg-surface">
        {/* Computador: tabela */}
        <div className="overflow-x-auto max-md:hidden">
          <table className="w-full min-w-[900px]">
            <thead>
              <tr>
                <th className={th}>Produto</th>
                <th className={th}>Status</th>
                <th className={th}>Estoque</th>
                <th className={`${th} text-right`}>Preço</th>
                <th className={th}>Tipo</th>
                <th className={th}>Coleções</th>
              </tr>
            </thead>
            <tbody>
              {list.map((p) => {
                const st = stockSummary(p);
                return (
                  <tr key={p.id} className="hover:bg-surface-2">
                    <td className={`${td} h-14 max-w-[360px]`}>
                      <Link href={`/loja/produtos/${encodeURIComponent(p.id)}`} className="group flex min-w-0 items-center gap-3">
                        <Thumb src={photoSrc(p.images[0]?.url, base, true)} />
                        <span className="min-w-0">
                          <span className="block truncate font-medium group-hover:underline">{p.name}</span>
                          <span className="mono block truncate text-[11px] text-fg-3">/{p.slug}</span>
                        </span>
                      </Link>
                    </td>
                    <td className={td}><Chip tone={PSTATUS[p.status].tone}>{PSTATUS[p.status].label}</Chip></td>
                    <td className={cx(td, TONE[st.tone])}>{st.text}</td>
                    <td className={`${td} num text-right`}>{brl(p.priceCents)}</td>
                    <td className={`${td} text-fg-2`}>{p.productType || <span className="text-fg-3">—</span>}</td>
                    <td className={`${td} max-w-[260px] truncate text-fg-2`}>{(p.collections ?? []).map((c) => colName.get(c) ?? c).join(", ") || <span className="text-fg-3">—</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {/* Celular: lista */}
        <ul className="divide-y divide-line md:hidden">
          {list.map((p) => {
            const st = stockSummary(p);
            return (
              <li key={p.id}>
                <Link href={`/loja/produtos/${encodeURIComponent(p.id)}`} className="flex items-center gap-3 px-3 py-3 active:bg-surface-2">
                  <Thumb src={photoSrc(p.images[0]?.url, base, true)} size={48} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium">{p.name}</span>
                      <Chip tone={PSTATUS[p.status].tone}>{PSTATUS[p.status].label}</Chip>
                    </span>
                    <span className={cx("mt-0.5 block truncate text-[12px]", TONE[st.tone])}>{st.text}</span>
                    <span className="mt-0.5 block truncate text-[12px] text-fg-3">{brl(p.priceCents)}{p.productType ? ` · ${p.productType}` : ""}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
        {!list.length && (
          <Empty title={cat.products.length ? "Nenhum produto com esse filtro." : "Nenhum produto ainda."}>
            {canEdit && !cat.products.length ? <p>Adicione o primeiro produto da loja.</p> : null}
          </Empty>
        )}
      </section>
      <p className="mt-3 text-fg-3">{num(cat.products.length)} produtos · {num(cat.products.reduce((n, p) => n + p.variants.filter((v) => !v.archived).length, 0))} variantes.{cat.mode === "local" ? " Modo local: o cadastro fica no arquivo da loja de teste (.data/loja.json → catalog) e aparece na hora na loja local." : ""}</p>
    </div>
  );
}
