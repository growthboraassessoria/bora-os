// Peças comuns do módulo Projetos Bora (servidor).
import { Chip, Empty } from "@/components/ui";
import { STATUS_LABEL, type ProjectStatus } from "@/lib/projetos/types";

export function ModeChip({ mode }: { mode: "supabase" | "local" }) {
  if (mode === "supabase") return null;
  return <Chip tone="warning" className="max-md:hidden">modo local · arquivo .data/projetos.json</Chip>;
}

export function StatusChip({ status }: { status: ProjectStatus }) {
  const tone = status === "no_ar" ? "signal" : status === "pausado" ? "warning" : status === "encerrado" ? "outline" : "neutral";
  return <Chip tone={tone}>{STATUS_LABEL[status] ?? status}</Chip>;
}

/** Banco sem o schema projetos: explica o que falta em vez de quebrar a página. */
export function ProjetosError({ error }: { error: unknown }) {
  const raw = error instanceof Error ? error.message : String((error as { message?: string })?.message ?? error);
  const setup = /schema|does not exist|relation|PGRST106|Invalid schema|not found/i.test(raw);
  return (
    <div className="p-4 md:p-6">
      <div className="rounded-md border border-line bg-surface">
        <Empty title={setup ? "O módulo Projetos Bora ainda não está ligado a este banco." : "Não foi possível carregar os projetos agora."}>
          {setup ? (
            <p>
              Aplique a migration <span className="mono">NNNN_projetos.sql</span> (em supabase/migrations-proposta), inclua <span className="mono">projetos</span> em
              Project Settings → API → Exposed schemas e importe os projetos do Vault com <span className="mono">scripts/projetos-import.mjs --sql</span>.
            </p>
          ) : (
            <p>Tente de novo em instantes.</p>
          )}
        </Empty>
      </div>
    </div>
  );
}

/** Data curta (DD/MM/AAAA) para itens do projeto. */
export function shortDate(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
}
