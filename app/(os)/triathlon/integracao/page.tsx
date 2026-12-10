import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { PageHead, Panel, Chip, LinkButton } from "@/components/ui";
import { CopyBlock } from "../../builder/cadastros/api/ui";
import { TRI_TOOL } from "@/lib/triathlon/api";
import { TriIntegrationKey } from "./ui";

export const metadata = { title: "Triathlon · Integração" };

const NEED = [
  { key: "tri.leads.read", label: "Ver candidatos do Triathlon", sensitive: false },
  { key: "tri.leads.pii", label: "Ver dados pessoais do Triathlon", sensitive: true },
] as const;

export default async function TriIntegracao() {
  const a = await requirePerm("tri.leads.read");
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://os.boraassessoria.com";
  const base = `${site}/api/v1/triathlon/candidatos`;
  const canKey = a.perms.has("mcp.connections.manage");
  const keyPerms = NEED.filter((p) => a.perms.has(p.key)).map((p) => ({ ...p }));

  return (
    <div className="min-h-0 flex-1 overflow-auto p-4 md:p-6">
      <PageHead
        eyebrow="Triathlon · Integração"
        title="API de candidatos (Audacia)"
        desc="Mesma porta da API de cadastros, para o Audacia, o CRM ou o n8n buscarem os candidatos do BORA Triathlon 70.3. Só leitura. Cada chamada fica registrada."
        right={<LinkButton href="/triathlon/atletas">Voltar aos candidatos</LinkButton>}
      />

      <div className="mb-4 flex flex-wrap gap-1.5">
        <Chip>v1</Chip>
        <Chip tone="outline">GET</Chip>
        <Chip tone="warning">dado pessoal</Chip>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Panel eyebrow="Endereço" title="Base da API">
            <CopyBlock label="Lista" value={`${base}?limite=100`} />
            <CopyBlock label="Sincronização incremental (o que mudou desde a última busca)" value={`${base}?atualizado_desde=2026-12-01T00:00:00-03:00&limite=100`} className="mt-2" />
            <p className="mt-3 text-fg-2">Header: <span className="mono text-fg">Authorization: Bearer bos_…</span></p>
          </Panel>

          <Panel eyebrow="O que sai" title="Tudo o que o candidato tem">
            <ul className="grid gap-2 text-fg-2 sm:grid-cols-2">
              {[
                "id (uuid), nome, e-mail e WhatsApp com 55",
                "Cidade, UF e consentimento de marketing",
                "Perfil do Meu Plano 113 (A, B ou C)",
                "Situação no funil, etapa e motivo de perda",
                "Responsável, próximo passo e último contato",
                "Senha criada e último acesso à área",
                "Canal, cupom, UTM e página de entrada",
                "Respostas do cadastro e sinais (inscrito sem assessoria, iniciante, sem bike)",
              ].map((t) => <li key={t} className="flex gap-2"><span className="text-signal">·</span><span>{t}</span></li>)}
            </ul>
            <p className="mt-3 text-fg-3">CPF e senha nunca saem. A API não cria, não edita e não apaga.</p>
          </Panel>

          <Panel eyebrow="Exemplos" title="curl e Audacia">
            <p className="mb-2 text-fg-2">Primeira página:</p>
            <CopyBlock value={`curl -sS "${base}?limite=100" \\\n  -H "Authorization: Bearer bos_COLE_A_CHAVE"`} mono />
            <p className="mb-2 mt-4 text-fg-2">Só o que mudou desde a última sincronização, só quem aceita marketing:</p>
            <CopyBlock value={`curl -sS "${base}?atualizado_desde=2026-12-01T00:00:00-03:00&marketing=true&limite=100" \\\n  -H "Authorization: Bearer bos_COLE_A_CHAVE"`} mono />
            <p className="mt-4 text-fg-3">
              No Audacia: GET com o header Authorization, a lista está em <span className="mono">data</span> e a paginação em <span className="mono">meta.next_offset</span> (passe em <span className="mono">pular</span>). Use o <span className="mono">id</span> como chave do contato. Não dispare campanha se <span className="mono">marketing_consent</span> for falso.
            </p>
          </Panel>

          <Panel eyebrow="Filtros" title="Na query string">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left">
                <thead>
                  <tr className="text-fg-3">
                    <th className="py-1.5 pr-3 font-medium">Parâmetro</th>
                    <th className="py-1.5 pr-3 font-medium">Exemplo</th>
                    <th className="py-1.5 font-medium">Efeito</th>
                  </tr>
                </thead>
                <tbody className="text-fg-2">
                  {[
                    ["limite / pular", "100 / 0", "Página de até 100"],
                    ["atualizado_desde", "2026-12-01T00:00:00-03:00", "Sync incremental (ordem do mais antigo ao mais novo)"],
                    ["criado_desde / criado_ate", "2026-11-27T00:00:00-03:00", "Janela de cadastro"],
                    ["situacao", "new, in_contact, proposal_sent, won, not_now, lost", "Situação no funil"],
                    ["etapa", "evaluation_requested, payment_confirmed…", "Etapa do site"],
                    ["perfil", "A, B ou C", "Perfil do Meu Plano 113"],
                    ["marketing", "true", "Só quem autorizou novidades"],
                  ].map(([k, e, d]) => (
                    <tr key={k} className="border-t border-line">
                      <td className="mono py-1.5 pr-3 text-fg">{k}</td>
                      <td className="mono py-1.5 pr-3">{e}</td>
                      <td className="py-1.5">{d}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>

        <div className="space-y-4">
          {canKey ? (
            <TriIntegrationKey perms={keyPerms} tool={TRI_TOOL} />
          ) : (
            <Panel title="Chave de integração">
              <p className="text-fg-2">Quem administra o MCP cria a chave aqui ou em <Link className="underline" href="/mcp">MCP → Conexões</Link>, com a ferramenta “{TRI_TOOL}”. A chave aparece uma vez.</p>
            </Panel>
          )}
          <Panel eyebrow="LGPD" title="Antes de ligar o Audacia">
            <ol className="list-decimal space-y-1.5 pl-4 text-fg-2">
              <li>A chave não vai para print, ticket nem grupo.</li>
              <li>Só dispare mensagem se <span className="mono text-fg">marketing_consent</span> for verdadeiro.</li>
              <li>60 chamadas por minuto. Chave vale no máximo 90 dias.</li>
              <li>Em produção, restrinja pelo IP do Audacia.</li>
            </ol>
          </Panel>
          <Panel eyebrow="Chamadas" title="Auditoria">
            <p className="text-fg-2">Cada GET entra em <Link className="underline" href="/mcp/chamadas">MCP → Chamadas</Link> como “{TRI_TOOL}”.</p>
          </Panel>
        </div>
      </div>
    </div>
  );
}
