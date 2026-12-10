import { requirePerm } from "@/lib/auth";
import { num, ago } from "@/lib/format";
import { PageHead, Panel, Stat, Chip, Bar, th, td, cx } from "@/components/ui";
import Link from "next/link";
import { snapshot } from "@/lib/triathlon/store";
import { listBenefitsFull } from "@/lib/triathlon/admin";
import { BenefitsManager, RedemptionStatus } from "../forms";
import { ModeChip, TriError } from "../parts";

export const metadata = { title: "Triathlon · Área do atleta" };
const CAT: Record<string, string> = { vestuario: "Roupas", equipamentos: "Equipamentos", bike: "Bike", lojas: "Lojas", saude: "Saúde", nutricao: "Nutrição", provas: "Provas", outros: "Outros" };
const MOD: Record<string, string> = { swim: "Natação", bike: "Ciclismo", run: "Corrida", brick: "Brick", strength: "Força" };

export default async function TriArea() {
  const a = await requirePerm("tri.dashboard.read");
  const canManage = a.perms.has("tri.area.manage");
  let snap, full;
  try {
    [snap, full] = await Promise.all([snapshot(), listBenefitsFull()]);
  } catch (e) {
    return <TriError error={e} />;
  }
  const since30 = Date.now() - 30 * 86_400_000;
  const active30 = snap.athletes.filter((a) => a.lastLoginAt && new Date(a.lastLoginAt).getTime() >= since30).length;
  const km = snap.workouts.reduce((t, w) => t + w.km, 0);
  const byMod = Object.keys(MOD).map((m) => ({ m, km: snap.workouts.filter((w) => w.modality === m).reduce((t, w) => t + w.km, 0), n: snap.workouts.filter((w) => w.modality === m).length }));
  const kmMax = Math.max(1, ...byMod.map((x) => x.km));
  const runy = snap.workouts.filter((w) => w.source === "runy").length;
  const recent = [...snap.redemptions].sort((x, y) => y.createdAt.localeCompare(x.createdAt)).slice(0, 60);
  const leadOf = new Map(snap.athletes.map((x) => [x.athleteId, x.leadId]));
  const nameOf = new Map(snap.athletes.map((a) => [a.athleteId, a.name]));
  const benefitOf = new Map(snap.benefits.map((b) => [b.id, b.title]));

  return (
    <div className="p-4 md:p-6">
      <PageHead eyebrow="Triathlon" title="Área do atleta" desc="Uso da área do atleta: acessos, treinos registrados e benefícios resgatados." right={<ModeChip mode={snap.mode} />} />
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-5">
        <Stat label="Com acesso" value={num(snap.members)} hint="Atletas que já entraram na área." />
        <Stat label="Ativos 30 dias" value={num(active30)} signal />
        <Stat label="Treinos" value={num(snap.workouts.length)} hint={`${num(runy)} vieram do Runy.`} />
        <Stat label="Km registrados" value={num(Math.round(km))} />
        <Stat label="Resgates" value={num(snap.redemptions.filter((r) => r.status !== "cancelado").length)} />
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-12">
        <Panel eyebrow="Treinos" title="Km por modalidade" className="xl:col-span-5">
          <ul className="grid gap-2">
            {byMod.map((x) => (
              <li key={x.m} className="grid grid-cols-[90px_1fr_110px] items-center gap-3 text-[12.5px]">
                <span className="text-fg-2">{MOD[x.m]}</span>
                <Bar value={x.km} max={kmMax} />
                <span className="mono text-right">{num(Math.round(x.km))} km · {x.n}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel
          eyebrow="Benefícios"
          title="Catálogo e resgates"
          className="xl:col-span-7"
          pad={false}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead>
                <tr>
                  <th className={th}>Benefício</th>
                  <th className={th}>Categoria</th>
                  <th className={th}>Quem</th>
                  <th className={`${th} text-right`}>Resgates</th>
                  <th className={`${th} text-right`}>Restam</th>
                </tr>
              </thead>
              <tbody>
                {snap.benefits.length === 0 && <tr><td className={td} colSpan={5}>Nenhum benefício cadastrado.</td></tr>}
                {snap.benefits.map((b) => (
                  <tr key={b.id}>
                    <td className={td}>
                      <span className={cx(!b.active && "text-fg-3")}>{b.title}</span> <span className="text-fg-3">· {b.partner} · {b.offerLabel}</span>
                      {b.example && <Chip tone="warning" className="ml-1">exemplo</Chip>}
                    </td>
                    <td className={td}>{CAT[b.category] ?? b.category}</td>
                    <td className={td}>{b.eligibility === "students" ? "Alunos" : "Todos"}</td>
                    <td className={`${td} mono text-right`}>{num(b.redeemed)}</td>
                    <td className={`${td} mono text-right`}>{b.remaining == null ? "∞" : num(b.remaining)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>

      <Panel eyebrow="Gerir" title="Benefícios da área do atleta" className="mt-3">
        <BenefitsManager benefits={full} canEdit={canManage} />
      </Panel>

      <Panel eyebrow="Últimos resgates" title="Quem resgatou o quê" className="mt-3" pad={false}>
        <div className="overflow-x-auto">
          <table className="w-full text-[12.5px]">
            <thead>
              <tr>
                <th className={th}>Atleta</th>
                <th className={th}>Benefício</th>
                <th className={th}>Status</th>
                <th className={th}>Quando</th>
              </tr>
            </thead>
            <tbody>
              {recent.length === 0 && <tr><td className={td} colSpan={4}>Nenhum resgate ainda.</td></tr>}
              {recent.map((r) => (
                <tr key={r.id}>
                  <td className={td}>{leadOf.get(r.athleteId) ? <Link href={`/triathlon/atletas/${leadOf.get(r.athleteId)}`} className="hover:underline">{nameOf.get(r.athleteId) ?? "—"}</Link> : (nameOf.get(r.athleteId) ?? "—")}</td>
                  <td className={td}>{benefitOf.get(r.benefitId) ?? "—"}</td>
                  <td className={td}>{canManage ? <RedemptionStatus id={r.id} status={r.status} canEdit /> : <Chip tone={r.status === "utilizado" ? "signal" : r.status === "cancelado" ? "danger" : "outline"}>{r.status}</Chip>}</td>
                  <td className={cx(td, "text-fg-3")}>{ago(r.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
