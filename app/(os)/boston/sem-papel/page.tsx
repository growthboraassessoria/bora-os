import { requirePerm } from "@/lib/auth";
import { PageHead, Panel } from "@/components/ui";

export const metadata = { title: "Road to Boston · Sem papel" };

// O membro tem boston.read no OS, mas não tem (ou não tem o) papel do Road to Boston para esta tela.
export default async function SemPapel() {
  const a = await requirePerm("boston.read");
  return (
    <div>
      <PageHead eyebrow="Road to Boston" title="Esta tela não faz parte do seu papel" />
      <Panel>
        <div className="grid max-w-2xl gap-3 text-fg-2">
          <p>
            O acesso ao módulo vem do BORA OS, mas o que cada pessoa faz no Road to Boston depende do papel dela no projeto:
            coordenação técnica, treinador, comercial, vínculo, growth ou super_admin.
          </p>
          <p>
            Peça a quem é <span className="text-fg">super_admin</span> do Road to Boston para atribuir seu papel em
            Road to Boston › Configurações › Papéis, informando o e-mail <span className="mono text-fg">{a.member.email}</span>.
          </p>
        </div>
      </Panel>
    </div>
  );
}
