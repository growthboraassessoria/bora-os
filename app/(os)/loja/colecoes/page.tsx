import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { Chip, Empty, LinkButton, th, td } from "@/components/ui";
import { photoBase, readCatalog } from "@/lib/loja/catalog";
import { photoSrc } from "@/lib/loja/catalog-types";
import { LojaError, ModeChip } from "../parts";
import { CatalogTabs, Thumb } from "../produtos/CatalogTabs";

export const metadata = { title: "Loja · Coleções" };

export default async function Colecoes() {
  const a = await requirePerm("loja.dashboard.read");
  let cat;
  try {
    cat = await readCatalog();
  } catch (e) {
    return <LojaError error={e} />;
  }
  const canEdit = a.perms.has("loja.catalog.manage");
  const base = photoBase();
  const rows = cat.collections.map((c) => {
    const ps = cat.products.filter((p) => p.collections?.includes(c.slug));
    return { c, total: ps.length, active: ps.filter((p) => p.status === "active").length, main: ps.filter((p) => p.categorySlug === c.slug).length };
  });

  return (
    <div className="p-4 md:p-6">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div className="max-md:w-full">
          <p className="eyebrow max-md:hidden">Loja · Catálogo</p>
          <h1 className="mt-1 text-[20px] font-semibold tracking-tight">Coleções</h1>
          <p className="mt-1 max-w-2xl text-fg-2">Grupos de produtos da loja (Camisetas, Volta 18K…). Um produto pode estar em várias. Na loja, cada coleção tem a sua página em <span className="mono">/colecao/endereço</span> e só aparece se tiver produto ativo.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-md:w-full">
          <ModeChip mode={cat.mode} />
          {canEdit && <LinkButton variant="primary" href="/loja/colecoes/nova" prefetch={false} className="max-md:flex-1">Criar coleção</LinkButton>}
        </div>
      </div>
      <CatalogTabs on="colecoes" />
      <section className="rounded-md border border-line bg-surface">
        <div className="overflow-x-auto max-md:hidden">
          <table className="w-full min-w-[720px]">
            <thead><tr><th className={th}>Coleção</th><th className={th}>Endereço</th><th className={`${th} text-right`}>Produtos</th><th className={`${th} text-right`}>Ativos</th><th className={`${th} text-right`}>Ordem</th><th className={th}>Na loja</th></tr></thead>
            <tbody>
              {rows.map(({ c, total, active }) => (
                <tr key={c.id} className="hover:bg-surface-2">
                  <td className={`${td} h-14`}>
                    <Link href={`/loja/colecoes/${encodeURIComponent(c.id)}`} className="group flex items-center gap-3">
                      <Thumb src={photoSrc(c.image, base, true)} />
                      <span className="font-medium group-hover:underline">{c.name}</span>
                    </Link>
                  </td>
                  <td className={`${td} mono text-[11px] text-fg-3`}>/colecao/{c.slug}</td>
                  <td className={`${td} num text-right`}>{total}</td>
                  <td className={`${td} num text-right`}>{active}</td>
                  <td className={`${td} num text-right text-fg-3`}>{c.position}</td>
                  <td className={td}>{active ? <Chip tone="signal">visível</Chip> : <Chip>sem produto ativo</Chip>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="divide-y divide-line md:hidden">
          {rows.map(({ c, total, active }) => (
            <li key={c.id}>
              <Link href={`/loja/colecoes/${encodeURIComponent(c.id)}`} className="flex items-center gap-3 px-3 py-3 active:bg-surface-2">
                <Thumb src={photoSrc(c.image, base, true)} size={48} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{c.name}</span>
                  <span className="mt-0.5 block truncate text-[12px] text-fg-3">{total} produto{total === 1 ? "" : "s"} · {active} ativo{active === 1 ? "" : "s"}</span>
                </span>
                {active ? <Chip tone="signal">visível</Chip> : null}
              </Link>
            </li>
          ))}
        </ul>
        {!rows.length && <Empty title="Nenhuma coleção ainda.">{canEdit ? <p>Crie a primeira coleção para organizar a loja.</p> : null}</Empty>}
      </section>
    </div>
  );
}
