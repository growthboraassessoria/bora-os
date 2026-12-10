import { requirePerm } from "@/lib/auth";
import { num, pct } from "@/lib/format";
import { PageHead, Panel, Chip, th, td, cx } from "@/components/ui";
import { snapshot, lojaUrl } from "@/lib/loja/store";
import { stockGrid } from "@/lib/loja/metrics";
import { brl } from "@/lib/loja/types";
import { LojaError, ModeChip } from "../parts";
import { PriceForm, StatusToggle, StockCell } from "./Editors";
import Link from "next/link";
import { readCatalog } from "@/lib/loja/catalog";
import { productOptions, valuesLabel, variantValues } from "@/lib/loja/catalog-types";
import { CatalogTabs } from "../produtos/CatalogTabs";

export const metadata = { title: "Loja · Inventário" };

export default async function Estoque() {
  const a = await requirePerm("loja.dashboard.read");
  let snap, cat;
  try {
    [snap, cat] = await Promise.all([snapshot(), readCatalog()]);
  } catch (e) {
    return <LojaError error={e} />;
  }
  const canEdit = a.perms.has("loja.catalog.manage");
  const local = snap.mode === "local";
  const grid = stockGrid(snap.orders, snap.products).sort((x, y) => (x.product.status === y.product.status ? x.product.position - y.product.position : x.product.status === "active" ? -1 : 1));
  const base = lojaUrl();
  // Rótulo da variante com todas as opções (Cor · Estilo · Tamanho); variante removida e já vendida aparece como arquivada.
  const label = new Map(cat.products.flatMap((p) => {
    const o = productOptions(p);
    return p.variants.map((v) => [v.id, `${valuesLabel(variantValues(v, o), o)}${v.archived ? " (arquivada)" : ""}`] as const);
  }));

  return (
    <div className="p-4 md:p-6">
      <PageHead eyebrow="Loja · Catálogo" title="Inventário"
        desc="Disponível é o que a loja ainda pode vender. Vendidas e reservadas já saíram do disponível. Ajuste o disponível quando entrar peça nova ou houver troca no balcão. Foto, preço, opções e variantes ficam na ficha de cada produto."
        right={<ModeChip mode={snap.mode} />} />
      <CatalogTabs on="inventario" />
      <div className="grid gap-4">
        {grid.map((g) => (
          <Panel key={g.product.id} pad={false}
            title={
              <span className="flex items-center gap-3">
                {base && g.product.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`${base}${g.product.image.replace("-1600", "-800")}`} alt="" className="h-10 w-10 rounded-xs bg-surface-3 object-cover" />
                ) : null}
                <span className="min-w-0">
                  <span className="block truncate">{g.product.name}</span>
                  <span className="mono block text-[11px] font-normal text-fg-3">{brl(g.product.priceCents)} · {num(g.sold)} vendidas · {brl(g.revenue)}</span>
                </span>
              </span>
            }
            right={<><Link href={`/loja/produtos/${encodeURIComponent(g.product.id)}`} className="eyebrow hover:text-fg">editar</Link>{g.product.status === "active" ? <Chip tone="signal">na loja</Chip> : <Chip>{g.product.status === "archived" ? "arquivado" : "oculto"}</Chip>}<StatusToggle productId={g.product.id} active={g.product.status === "active"} canEdit={canEdit} local={local} /></>}>
            <div className="border-b border-line px-4 py-2.5"><PriceForm productId={g.product.id} cents={g.product.priceCents} canEdit={canEdit} local={local} /></div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px]">
                <thead><tr><th className={th}>Variante</th><th className={th}>SKU</th><th className={`${th} text-right`}>Vendidas</th><th className={`${th} text-right`}>Retiradas</th><th className={`${th} text-right`}>Reservadas</th><th className={`${th} text-right`}>Disponível</th><th className={`${th} text-right`}>Vendido</th></tr></thead>
                <tbody>
                  {g.rows.map((r) => (
                    <tr key={r.variantId} className="hover:bg-surface-2">
                      <td className={`${td} mono font-medium`}>{label.get(r.variantId) ?? <>{r.size}{r.color && g.rows.some((x) => x.color !== r.color) ? <span className="ml-1.5 font-normal text-fg-3">{r.color}</span> : null}</>}</td>
                      <td className={`${td} mono text-[11px] text-fg-3`}>{r.variantId.toUpperCase()}</td>
                      <td className={`${td} num text-right`}>{num(r.sold)}</td>
                      <td className={`${td} num text-right text-fg-3`}>{num(r.pickedUp)}</td>
                      <td className={`${td} num text-right text-fg-3`}>{num(r.reserved)}</td>
                      <td className={cx(td, "text-right", r.available === 0 && "text-danger")}><StockCell variantId={r.variantId} stock={r.available} canEdit={canEdit} /></td>
                      <td className={`${td} num text-right text-fg-3`}>{pct(r.total ? (r.sold / r.total) * 100 : null, 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}
