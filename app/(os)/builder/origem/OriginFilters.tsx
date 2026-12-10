"use client";
import { PeriodPicker, UfPicker, useSetParam } from "@/components/builder/Filters";
import { Chip, cx } from "@/components/ui";
import { CHANNEL_LABEL, CHANNEL_ORDER } from "./insights";
import { TouchToggle } from "./TouchToggle";

type Opt = { value: string; label: string; n?: number };

export function OriginFilters({
  period,
  touch,
  uf,
  allowedUfs,
  fonte,
  canal,
  meio,
  campanha,
  sources,
  media,
  campaigns,
}: {
  period: string;
  touch: string;
  uf?: string;
  allowedUfs?: string[] | null;
  fonte?: string;
  canal?: string;
  meio?: string;
  campanha?: string;
  sources: Opt[];
  media: Opt[];
  campaigns: Opt[];
}) {
  const set = useSetParam();
  const active = [fonte, canal, meio, campanha, uf].filter(Boolean).length;

  return (
    <div className="mb-4 space-y-3 rounded-md border border-line bg-surface p-3 md:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="eyebrow">Filtros</p>
          <p className="mt-0.5 text-[12px] text-fg-3">
            {active ? `${active} filtro${active === 1 ? "" : "s"} ativo${active === 1 ? "" : "s"}` : "Período, toque e recorte por canal"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <UfPicker value={uf} allowed={allowedUfs} />
          <TouchToggle value={touch} />
          <PeriodPicker value={period} />
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Canal">
        <FilterChip label="Todos os canais" on={!canal} onClick={() => set({ canal: null })} />
        {CHANNEL_ORDER.map((id) => (
          <FilterChip key={id} label={CHANNEL_LABEL[id]} on={canal === id} onClick={() => set({ canal: canal === id ? null : id })} />
        ))}
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        <FilterSelect
          label="Fonte"
          value={fonte ?? ""}
          options={sources}
          onChange={(v) => set({ fonte: v || null })}
        />
        <FilterSelect
          label="Meio"
          value={meio ?? ""}
          options={media}
          onChange={(v) => set({ meio: v || null })}
        />
        <FilterSelect
          label="Campanha"
          value={campanha ?? ""}
          options={campaigns}
          onChange={(v) => set({ campanha: v || null })}
        />
      </div>

      {active > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {fonte && <Chip tone="signal">fonte {fonte}</Chip>}
          {canal && <Chip tone="signal">canal {CHANNEL_LABEL[canal] ?? canal}</Chip>}
          {meio && <Chip tone="signal">meio {meio}</Chip>}
          {campanha && <Chip tone="signal">campanha {campanha}</Chip>}
          {uf && <Chip tone="outline">UF {uf}</Chip>}
          <button
            type="button"
            className="eyebrow text-fg-3 hover:text-fg"
            onClick={() => set({ fonte: null, canal: null, meio: null, campanha: null, uf: null })}
          >
            limpar filtros
          </button>
        </div>
      )}
    </div>
  );
}

function FilterChip({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        "mono h-7 rounded-sm border px-2.5 text-[11px] uppercase tracking-[0.06em]",
        on ? "border-active bg-signal-soft text-fg" : "border-line-strong text-fg-3 hover:text-fg",
      )}
    >
      {label}
    </button>
  );
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: Opt[];
  onChange: (v: string) => void;
}) {
  return (
    <label className="block min-w-0">
      <span className="eyebrow mb-1 block">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        className="h-10 w-full rounded-[10px] border border-line-strong bg-bg px-2 text-[12px] text-fg md:h-8 md:rounded-sm"
      >
        <option value="">Todas</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}{o.n != null ? ` (${o.n})` : ""}
          </option>
        ))}
      </select>
    </label>
  );
}
