import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { requirePerm } from "@/lib/auth";
import { PageHead, Panel } from "@/components/ui";
import { NewAthleteForm } from "../../forms";

export const metadata = { title: "Triathlon · Cadastrar atleta" };

export default async function NovoAtleta() {
  await requirePerm("tri.leads.manage");
  return (
    <div className="p-4 md:p-6">
      <Link href="/triathlon/atletas" className="press mb-3 inline-flex min-h-10 items-center gap-1 text-[12px] text-fg-3 hover:text-fg md:min-h-0">
        <ChevronLeft size={14} /> Atletas
      </Link>
      <PageHead eyebrow="Triathlon · Atletas" title="Cadastrar atleta" desc="Para quem fechou pelo WhatsApp, por indicação ou presencialmente. O atleta entra na área dele com este e-mail (código enviado por e-mail)." />
      <div className="max-w-3xl">
        <Panel eyebrow="Novo cadastro" title="Dados do atleta">
          <NewAthleteForm />
        </Panel>
      </div>
    </div>
  );
}
