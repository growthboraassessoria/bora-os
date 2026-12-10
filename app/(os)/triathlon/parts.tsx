// Peças comuns do módulo Triathlon.
import { Chip, Empty } from "@/components/ui";

export function ModeChip({ mode }: { mode: "supabase" | "local" }) {
  if (mode === "supabase") return null;
  return <Chip tone="warning" className="max-md:hidden">modo local · dados de teste da página</Chip>;
}

/** Banco sem o schema tri: explica o que falta em vez de quebrar a página. */
export function TriError({ error }: { error: unknown }) {
  const raw = error instanceof Error ? error.message : String((error as { message?: string })?.message ?? error);
  const setup = /schema|does not exist|relation|PGRST106|Invalid schema|not found/i.test(raw);
  return (
    <div className="p-4 md:p-6">
      <div className="rounded-md border border-line bg-surface">
        <Empty title={setup ? "O BORA Triathlon ainda não está ligado a este banco." : "Não foi possível carregar o Triathlon agora."}>
          {setup ? (
            <p>
              Aplique as migrations <span className="mono">NNNN_tri_brasilia.sql</span>, <span className="mono">NNNN_tri_area.sql</span> e{" "}
              <span className="mono">NNNN_os_triathlon.sql</span> (em projetos/bora-triathlon/supabase/migrations-proposta) e inclua <span className="mono">tri</span> em Project Settings → API → Exposed schemas.
            </p>
          ) : (
            <p>Tente de novo em instantes.</p>
          )}
        </Empty>
      </div>
    </div>
  );
}
