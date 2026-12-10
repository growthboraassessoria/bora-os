// Peças comuns do módulo Loja.
import { Chip, Empty } from "@/components/ui";
import type { LItem } from "@/lib/loja/types";

export function ModeChip({ mode }: { mode: "supabase" | "local" }) {
  if (mode === "supabase") return null;
  return <Chip tone="warning" className="max-md:hidden">modo local · pedidos de teste da loja</Chip>;
}

/** Banco sem o schema da loja: explica o que falta em vez de quebrar a página. */
export function LojaError({ error }: { error: unknown }) {
  const raw = error instanceof Error ? error.message : String((error as { message?: string })?.message ?? error);
  const setup = /schema|does not exist|relation|PGRST106|Invalid schema|not found/i.test(raw);
  const v2 = /loja\.(settings|checkouts|events)|'(settings|checkouts|events)'|PGRST205|column .* does not exist/i.test(raw);
  if (v2) {
    return (
      <div className="p-4 md:p-6">
        <div className="rounded-md border border-line bg-surface">
          <Empty title="Falta a migration 0029 da loja neste banco.">
            <p>Aplique <span className="mono">0029_loja_v2.sql</span> (descontos, loja com senha, carrinhos e analytics) e recarregue.</p>
          </Empty>
        </div>
      </div>
    );
  }
  return (
    <div className="p-4 md:p-6">
      <div className="rounded-md border border-line bg-surface">
        <Empty title={setup ? "A loja ainda não está ligada a este banco." : "Não foi possível carregar a loja agora."}>
          {setup ? (
            <p>Aplique a migration <span className="mono">0024_loja.sql</span>, rode o <span className="mono">seed.sql</span> da loja e inclua <span className="mono">loja</span> em Project Settings → API → Exposed schemas.</p>
          ) : (
            <p>Tente de novo em instantes.</p>
          )}
        </Empty>
      </div>
    </div>
  );
}

/** Nome curto para a etiqueta: sem "Camiseta/Regata" e só até o primeiro " - " ("CARBS Gel BORA - Maracujá - Pack…" → "CARBS Gel BORA"). */
const shortItem = (name: string) => name.split(" - ")[0].replace(/^(Camiseta|Regata) /, "");

export function Items({ items, big }: { items: LItem[]; big?: boolean }) {
  return (
    <span className="flex min-w-0 max-w-full flex-wrap gap-1">
      {items.map((i) =>
        big ? (
          <span key={i.variantId} className="inline-flex items-center gap-2 rounded-sm border border-line-strong bg-bg py-1 pl-1 pr-3">
            <span className="mono grid h-9 min-w-9 place-items-center rounded-xs bg-signal px-1.5 text-[15px] font-semibold text-signal-ink">{i.size}</span>
            <span className="text-[14px] font-medium">{i.quantity > 1 ? `${i.quantity}× ` : ""}{i.name}</span>
          </span>
        ) : (
          <span key={i.variantId} className="min-w-0 max-w-full" title={`${i.quantity}× ${i.name} · ${i.size}`}>
            <Chip tone="outline" className="max-w-[220px]">
              <span className="min-w-0 truncate">{i.quantity > 1 ? `${i.quantity}× ` : ""}{shortItem(i.name)} {i.size}</span>
            </Chip>
          </span>
        ),
      )}
    </span>
  );
}
