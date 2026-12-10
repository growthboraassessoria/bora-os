import { clsx } from "clsx";
import Link from "next/link";

// Primitivas do módulo Road to Boston no visual do BORA OS (mesmos tokens de PageHead, Panel e Stat).
export function OsTitle({ title, kicker, children, actions }: { title: string; kicker?: string; children?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="max-md:w-full">
        <p className="eyebrow max-md:hidden">{kicker ? `Road to Boston · ${kicker}` : "Road to Boston"}</p>
        <h1 className="mt-1 text-[20px] font-semibold tracking-tight text-fg">{title}</h1>
        {children && <div className="mt-1 max-w-3xl text-fg-2">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 max-md:w-full">{actions}</div>}
    </div>
  );
}

export function Card({ title, children, className, actions }: { title?: string; children: React.ReactNode; className?: string; actions?: React.ReactNode }) {
  return (
    <section className={clsx("rounded-md border border-line bg-surface", className)}>
      {title && (
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <h2 className="truncate text-[13.5px] font-semibold text-fg">{title}</h2>
          {actions}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Kpi({ label, value, hint, tone }: { label: string; value: React.ReactNode; hint?: string; tone?: "alert" | "signal" }) {
  return (
    <div className="rounded-md border border-line bg-surface p-4">
      <p className="eyebrow">{label}</p>
      <p className={clsx("num mt-2 text-[26px] font-semibold tracking-tight", tone === "alert" ? "text-danger" : tone === "signal" ? "text-signal-text" : "text-fg")}>{value}</p>
      {hint && <p className="mt-1 text-xs text-fg-3">{hint}</p>}
    </div>
  );
}

const PILL: Record<string, string> = {
  PRELIM_ELIGIBLE: "border-active text-signal-text",
  PRELIM_ALMOST: "border-warning text-warning",
  PRELIM_NOT_NOW: "border-line text-fg-2",
  UNDER_REVIEW: "border-line-strong text-fg-2",
  NEEDS_INFO: "border-warning text-warning",
  TECH_APPROVED: "border-active text-signal-text",
  TECH_NOT_APPROVED: "border-line text-fg-2",
  REASSESSMENT_PENDING: "border-line-strong text-fg-2",
  WITHDRAWN: "border-line text-fg-3",
};

export function Pill({ children, status, className }: { children: React.ReactNode; status?: string; className?: string }) {
  return (
    <span className={clsx("eyebrow inline-flex items-center whitespace-nowrap rounded-[2px] border px-1.5 py-0.5 text-[0.58rem]",
      (status && PILL[status]) ?? "border-line text-fg-2", className)}>{children}</span>
  );
}

export function Table({ head, children, empty }: { head: string[]; children: React.ReactNode; empty?: string }) {
  return (
    <div className="overflow-x-auto rounded-md border border-line">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="bg-surface-2">
          <tr>{head.map((h) => <th key={h} scope="col" className="eyebrow whitespace-nowrap px-3 py-2.5 text-[0.6rem] font-normal text-fg-3">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
      {empty && <p className="p-6 text-center text-sm text-fg-3">{empty}</p>}
    </div>
  );
}

export function Td({ children, className, mono }: { children: React.ReactNode; className?: string; mono?: boolean }) {
  return <td className={clsx("px-3 py-2.5 align-top", mono && "num font-mono text-[0.8rem]", className)}>{children}</td>;
}

export function RowLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className="font-medium text-fg underline-offset-4 hover:text-signal-text hover:underline">{children}</Link>;
}

export function PendingIntegration({ children }: { children: React.ReactNode }) {
  return <p className="rounded-md border border-warning bg-warning-soft px-3 py-2 text-sm text-fg">{children}</p>;
}
