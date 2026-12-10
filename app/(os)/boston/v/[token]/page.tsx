// QR interno do Passport, agora dentro do OS. O site do Boston encaminha /v/<token> para cá.
// Só a equipe com papel no projeto vê o mínimo para conferir elegibilidade; cada consulta entra na auditoria.
import { requireStaff } from "@/lib/boston/auth/session";
import { asService } from "@/lib/boston/db";
import { MEMBERSHIP_LABEL } from "@/lib/boston/domain/athlete-status";
import { KV, PageHead, Panel } from "@/components/ui";

export const metadata = { title: "Road to Boston · Verificação de passaporte" };
export const dynamic = "force-dynamic";

export default async function VerifyPassport({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ctx = await requireStaff("super_admin", "technical_director", "coach", "membership_verifier");
  if (!/^[0-9a-f]{32}$/.test(token)) {
    return (
      <div>
        <PageHead eyebrow="Road to Boston" title="Código inválido" desc="Este QR não é de um Boston Passport." />
      </div>
    );
  }
  // Leitura mínima com a chave de serviço, depois de conferir o papel. Registra a consulta na auditoria.
  const [row] = await asService(async (tx) => {
    const r = await tx`
      select p.passport_number, split_part(p.full_name, ' ', 1) as first_name, s.membership_verified, s.access_status, s.journey_status
      from rtb.profiles p join rtb.athlete_states s on s.user_id = p.user_id where p.passport_token = ${token} and p.deleted_at is null`;
    await tx`insert into rtb.audit_logs (actor_id, action, entity, entity_id, data) values (${ctx.user.id}, 'passport.qr_checked', 'profiles', ${r[0]?.passport_number ?? "nao_encontrado"}, '{}'::jsonb)`;
    return r;
  });
  return (
    <div>
      <PageHead eyebrow="Road to Boston · Verificação interna" title={row ? String(row.first_name) : "Passaporte não encontrado"} />
      {row && (
        <Panel className="max-w-md">
          <KV k="Passaporte" v={String(row.passport_number)} mono />
          <KV k="Vínculo" v={MEMBERSHIP_LABEL[row.membership_verified as keyof typeof MEMBERSHIP_LABEL]} />
          <KV k="Acesso" v={String(row.access_status)} />
          <KV k="Jornada" v={String(row.journey_status)} />
          <p className="mt-3 text-xs text-fg-3">Consulta registrada na auditoria.</p>
        </Panel>
      )}
    </div>
  );
}
