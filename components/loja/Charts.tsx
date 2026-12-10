"use client";
// Vendas da loja: receita (sinal) e pedidos pagos (cinza). Mesmo estilo dos gráficos do Builder.
import { Area, Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const axis = { stroke: "var(--fg-3)", fontSize: 10.5, fontFamily: "var(--font-mono)", tickLine: false, axisLine: false } as const;
const brl = (n: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(n);

function Tip({ active, payload, label }: { active?: boolean; payload?: { dataKey: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-sm border border-line-strong bg-surface px-3 py-2 text-[12px] shadow-[var(--shadow)]">
      <p className="eyebrow mb-1">{label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="num flex items-center gap-2">
          <span className="h-2 w-2" style={{ background: p.color }} />
          {p.dataKey === "revenue" ? `Receita: ${brl(p.value)}` : `Pedidos pagos: ${p.value}`}
        </p>
      ))}
    </div>
  );
}

export function SalesChart({ data, grain }: { data: { at: string; revenue: number; orders: number }[]; grain: "day" | "hour" }) {
  const rows = data.map((d) => ({ ...d, label: grain === "hour" ? `${d.at.slice(11, 13)}h` : `${d.at.slice(8, 10)}/${d.at.slice(5, 7)}` }));
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer>
        <ComposedChart data={rows} margin={{ top: 8, right: 18, bottom: 0, left: -6 }}>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis dataKey="label" {...axis} minTickGap={24} />
          <YAxis yAxisId="r" {...axis} tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))} />
          <YAxis yAxisId="o" orientation="right" hide allowDecimals={false} />
          <Tooltip content={<Tip />} cursor={{ fill: "var(--surface-2)" }} />
          <Bar yAxisId="o" dataKey="orders" fill="var(--chart-3)" radius={1} isAnimationActive={false} />
          <Area yAxisId="r" type="monotone" dataKey="revenue" stroke="var(--chart-1)" fill="var(--chart-1)" fillOpacity={0.18} strokeWidth={1.75} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

function TrafficTip({ active, payload, label }: { active?: boolean; payload?: { dataKey: string; value: number; color: string }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-sm border border-line-strong bg-surface px-3 py-2 text-[12px] shadow-[var(--shadow)]">
      <p className="eyebrow mb-1">{label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="num flex items-center gap-2">
          <span className="h-2 w-2" style={{ background: p.color }} />
          {p.dataKey === "visitors" ? `Visitantes: ${p.value}` : `Sessões: ${p.value}`}
        </p>
      ))}
    </div>
  );
}

/** Analytics da loja: visitantes únicos (sinal) e sessões (cinza) por dia ou hora. */
export function TrafficChart({ data, grain }: { data: { at: string; visitors: number; sessions: number }[]; grain: "day" | "hour" }) {
  const rows = data.map((d) => ({ ...d, label: grain === "hour" ? `${d.at.slice(11, 13)}h` : `${d.at.slice(8, 10)}/${d.at.slice(5, 7)}` }));
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer>
        <ComposedChart data={rows} margin={{ top: 8, right: 18, bottom: 0, left: -18 }}>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis dataKey="label" {...axis} minTickGap={24} />
          <YAxis {...axis} allowDecimals={false} />
          <Tooltip content={<TrafficTip />} cursor={{ fill: "var(--surface-2)" }} />
          <Line type="monotone" dataKey="sessions" stroke="var(--chart-2)" strokeWidth={1.5} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
          <Area type="monotone" dataKey="visitors" stroke="var(--chart-1)" fill="var(--chart-1)" fillOpacity={0.18} strokeWidth={1.75} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
