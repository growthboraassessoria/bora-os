// Abas do catálogo, como na Shopify: Produtos · Coleções · Inventário.
import Link from "next/link";
import { cx } from "@/components/ui";

const TABS = [
  { id: "produtos", href: "/loja/produtos", label: "Produtos" },
  { id: "colecoes", href: "/loja/colecoes", label: "Coleções" },
  { id: "inventario", href: "/loja/estoque", label: "Inventário" },
] as const;

export function CatalogTabs({ on }: { on: (typeof TABS)[number]["id"] }) {
  return (
    <nav aria-label="Catálogo" className="no-scrollbar -mx-4 mb-4 flex gap-1 overflow-x-auto border-b border-line px-4 md:mx-0 md:px-0">
      {TABS.map((t) => (
        <Link key={t.id} href={t.href} aria-current={on === t.id ? "page" : undefined}
          className={cx("-mb-px flex h-9 shrink-0 items-center border-b-2 px-3 text-[13px]", on === t.id ? "border-signal text-fg" : "border-transparent text-fg-3 hover:text-fg")}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

/** Miniatura quadrada; sem foto, um quadro vazio. */
export function Thumb({ src, size = 40, alt = "" }: { src: string; size?: number; alt?: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} width={size} height={size} loading="lazy" className="shrink-0 rounded-xs border border-line bg-surface-3 object-cover" style={{ width: size, height: size }} />
  ) : (
    <span aria-hidden className="block shrink-0 rounded-xs border border-dashed border-line-strong bg-surface-2" style={{ width: size, height: size }} />
  );
}
