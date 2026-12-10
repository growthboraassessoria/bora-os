// Medidor de etapas (lista), chip da etapa e linha do tempo do processo (ficha), cada etapa na sua cor (tokens --st-* em app/globals.css).
// Sem estado: serve para servidor e navegador.
import { cx } from "@/components/ui";
import { dateTime } from "@/lib/format";
import { dur, EXCEPTIONS, PAYMENT, stations, stTone, type Flow } from "@/lib/loja/etapas";

// Cada segmento usa a cor da própria etapa (classe st-<etapa> → --st): feita mais clara, atual cheia, pulada vazada.
const SEG: Record<string, string> = {
  done: "bg-(--st)/45",
  current: "bg-(--st)",
  skipped: "border border-(--st)/60 bg-transparent",
  todo: "bg-surface-3",
  stopped: "bg-danger",
};

const SHORT: Record<string, string> = { recebido: "Aguardando", pagamento: "Pago", processamento: "Processando", separacao: "Separado", recusado: "Recusado", expirado: "Expirado", cancelado: "Cancelado", estornado: "Estornado" };
/** Versão curta para a tabela. */
export function stageShort(f: Flow) {
  const id = f.exception ?? f.station!;
  if (id === "pronto") return f.fulfillment === "shipping" ? "Enviado" : "Pronto p/ retirada";
  if (id === "retirado") return f.fulfillment === "shipping" ? "Entregue" : "Retirado";
  return SHORT[id];
}

/** Etapa atual em texto (o mesmo nome da estação ou da exceção). */
export function stageLabel(f: Flow) {
  if (f.exception) return EXCEPTIONS.find((e) => e.id === f.exception)!.label;
  const s = stations(f.fulfillment).find((x) => x.id === f.station)!;
  return f.station === "recebido" ? "Aguardando pagamento" : s.state;
}

/** Cor da etapa em que o pedido está (exceção = vermelho). */
export const flowTone = (f: Flow) => stTone(f.exception ? null : f.station);

/** Chip da etapa atual, na cor da etapa. Atrasado ganha o ponto âmbar e o tempo parado. */
export function StageChip({ flow: f, short, className }: { flow: Flow; short?: boolean; className?: string }) {
  return (
    <span className={cx(flowTone(f), "inline-flex h-[20px] min-w-0 max-w-full items-center gap-1.5 rounded-xs bg-(--st)/12 px-1.5 text-[11.5px] text-(--st)", className)}>
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-(--st)" aria-hidden />
      <span className="truncate">{short ? stageShort(f) : stageLabel(f)}</span>
      {f.late && <span className="mono flex shrink-0 items-center gap-1 text-[10.5px] text-warning" title="Acima do limite desta estação"><span className="late-dot h-1.5 w-1.5 shrink-0 rounded-full" aria-hidden />{dur(f.ageH)}</span>}
    </span>
  );
}

/** Segmentos na cor de cada etapa: feitas mais claras, atual cheia, puladas vazadas, exceção em vermelho. */
export function StageMeter({ flow: f, showLabel = true, short, chip, className }: { flow: Flow; showLabel?: boolean; short?: boolean; chip?: boolean; className?: string }) {
  return (
    <span className={cx("inline-flex min-w-0 items-center gap-2", className)} title={f.steps.map((s) => `${s.label}: ${s.state === "skipped" ? "pulou" : s.state === "done" ? "feito" : s.state === "current" ? "agora" : s.state === "stopped" ? "parou aqui" : "—"}`).join(" · ")}>
      <span className="flex shrink-0 gap-[2px]" aria-hidden>
        {f.steps.map((s) => <span key={s.id} className={cx(stTone(s.id), "h-2 w-2.5 rounded-[1px]", SEG[s.state])} />)}
      </span>
      {showLabel && (chip ? <StageChip flow={f} short={short} /> : (
        <span className={cx(flowTone(f), "truncate text-[12px] text-(--st)")}>
          {short ? stageShort(f) : stageLabel(f)}
          {f.late && <span className="mono ml-1.5 text-[10.5px] text-warning">· {dur(f.ageH)}</span>}
        </span>
      ))}
    </span>
  );
}

export function PaymentChip({ flow: f, className }: { flow: Flow; className?: string }) {
  const p = PAYMENT[f.payment];
  return (
    <span className={cx(
      "mono inline-flex h-[18px] items-center gap-1 whitespace-nowrap rounded-xs px-1.5 text-[10px] uppercase tracking-[0.06em]",
      p.tone === "signal" && "bg-signal text-signal-ink",
      p.tone === "outline" && "border border-line-strong text-fg-2",
      p.tone === "danger" && "bg-danger-soft text-danger",
      p.tone === "warning" && "bg-warning-soft text-warning",
      p.tone === "neutral" && "bg-surface-3 text-fg-3",
      className,
    )}>
      {f.payment === "aguardando" && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-fg-3" />}
      {p.label}
    </span>
  );
}

/** Linha do tempo do processo: cada etapa com data, hora e quem fez. */
export function StageTimeline({ flow: f }: { flow: Flow }) {
  return (
    <ol className="grid grid-cols-1 gap-0">
      {f.steps.map((s, i) => {
        const last = i === f.steps.length - 1;
        return (
          <li key={s.id} className="relative flex gap-3 pb-2.5 last:pb-0">
            {!last && <span className={cx(stTone(s.id), "absolute left-[7px] top-4 bottom-0 w-px", s.state === "done" || s.state === "skipped" ? "bg-(--st)/50" : "bg-line")} aria-hidden />}
            <span className={cx(stTone(s.id), "relative z-10 mt-0.5 grid h-[15px] w-[15px] shrink-0 place-items-center rounded-xs", SEG[s.state], s.state === "todo" && "border border-line-strong", s.state === "current" && "ring-2 ring-(--st)/25")} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="flex items-baseline justify-between gap-2">
                <span className={cx("truncate", s.state === "current" ? cx(stTone(s.id), "font-semibold text-(--st)") : s.state === "todo" ? "text-fg-3" : s.state === "stopped" ? "font-medium text-danger" : "text-fg-2")}>
                  <span className="mono mr-1.5 text-[10px] text-fg-3">{String(i + 1).padStart(2, "0")}</span>{s.label}
                </span>
                <span className="mono shrink-0 text-[10.5px] text-fg-3">
                  {s.state === "skipped" ? "pulou" : s.at ? dateTime(s.at) : s.state === "current" ? "agora" : "—"}
                </span>
              </p>
              {(s.by || s.state === "current" || s.state === "stopped") && (
                <p className="truncate text-[11.5px] text-fg-3">
                  {s.by ?? ""}
                  {s.state === "current" && i < f.steps.length - 1 && <>{s.by ? " · " : ""}parado há {dur(f.ageH)}{f.late && <span className="inline-flex items-center gap-1 text-warning"> · <span className="late-dot h-1.5 w-1.5 shrink-0 rounded-full" aria-hidden />acima do limite</span>}</>}
                  {s.state === "stopped" && <>{s.by ? " · " : ""}parou aqui: {EXCEPTIONS.find((e) => e.id === f.exception)?.label.toLowerCase()}</>}
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
