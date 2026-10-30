import Link from "next/link";
import { requirePerm } from "@/lib/auth";
import { PageHead, Panel, Chip, LinkButton } from "@/components/ui";
import { API_UPDATED, API_VERSION, apiDocsMarkdown } from "@/lib/api/docs";
import { CopyBlock, DownloadDocs, IntegrationKey } from "./ui";

export const metadata = { title: "API de cadastros" };

const NEED = ["builder.leads.read", "builder.leads.pii", "builder.leads.export"] as const;

export default async function ApiCadastros() {
  const a = await requirePerm("builder.leads.read");
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://os.boraassessoria.com";
  const md = apiDocsMarkdown(site);
  const canKey = a.perms.has("mcp.connections.manage");
  const keyPerms = NEED.filter((k) => a.perms.has(k)).map((k) => ({
    key: k,
    label: k === "builder.leads.read" ? "Ver cadastros" : k === "builder.leads.pii" ? "Ver dados pessoais" : "Exportar cadastros",
    sensitive: k !== "builder.leads.read",
  }));

  return (
    <div className="min-h-0 flex-1 overflow-auto p-4 md:p-6">
      <PageHead
        eyebrow="Builder · Cadastros"
        title="API de cadastros"
        desc="Porta para o time de marketing e de tecnologia ligar o CRM, a mídia ou o n8n na base da campanha. Só leitura. Cada chamada fica registrada."
        right={
          <div className="flex gap-2">
            <DownloadDocs markdown={md} />
            <LinkButton href="/builder/cadastros">Voltar à lista</LinkButton>
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap gap-1.5">
        <Chip>v{API_VERSION}</Chip>
        <Chip tone="outline">{API_UPDATED}</Chip>
        <Chip tone="outline">GET</Chip>
        <Chip tone="warning">dado pessoal</Chip>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <Panel eyebrow="Endereço" title="Base da API">
            <CopyBlock label="URL" value={`${site}/api/v1`} />
            <CopyBlock label="Lista" value={`${site}/api/v1/cadastros?limite=100`} className="mt-2" />
            <CopyBlock label="OpenAPI" value={`${site}/api/v1/openapi`} className="mt-2" />
            <p className="mt-3 text-fg-2">Header: <span className="mono text-fg">Authorization: Bearer bos_…</span></p>
          </Panel>

          <Panel eyebrow="O que sai" title="Tudo o que o cadastro tem">
            <ul className="grid gap-2 text-fg-2 sm:grid-cols-2">
              {[
                "BORA ID, nome e código de indicação",
                "E-mail, WhatsApp (com 55), CPF, nascimento, sexo",
                "CEP, cidade, UF e coordenadas",
                "Consentimento de privacidade e de marketing",
                "UTM, primeiro e último toque",
                "Respostas da qualificação",
                "Fundador, tags e indicações",
                "Check-ins nas Unidades BORA",
              ].map((t) => <li key={t} className="flex gap-2"><span className="text-signal">·</span><span>{t}</span></li>)}
            </ul>
            <p className="mt-3 text-fg-3">A ficha (GET por id) acrescenta a rede de indicação, os eventos e as notas internas. A API não cria, não edita e não apaga.</p>
          </Panel>

          <Panel eyebrow="Exemplos" title="curl, n8n e CRM">
            <p className="mb-2 text-fg-2">Primeira página, só quem aceita marketing:</p>
            <CopyBlock
              value={`curl -sS "${site}/api/v1/cadastros?limite=100&marketing=true" \\\n  -H "Authorization: Bearer bos_COLE_A_CHAVE"`}
              mono
            />
            <p className="mb-2 mt-4 text-fg-2">Ficha pelo BORA ID:</p>
            <CopyBlock
              value={`curl -sS "${site}/api/v1/cadastros/1" \\\n  -H "Authorization: Bearer bos_COLE_A_CHAVE"`}
              mono
            />
            <p className="mt-4 text-fg-3">n8n: HTTP Request GET, header Authorization, a lista está em <span className="mono">data</span>. Make: o mesmo. Importe no CRM o <span className="mono">id</span> (uuid) e o <span className="mono">whatsapp</span>. Não dispare campanha se <span className="mono">marketing_consent</span> for falso.</p>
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
                    ["uf", "GO", "Estado"],
                    ["cidade", "go-goiania", "Slug da cidade"],
                    ["site", "vamos-em-frente", "BR ou vamos-em-frente-us"],
                    ["fonte", "instagram", "UTM. (direto) = sem UTM"],
                    ["indicado, fundador, respondeu, marketing", "true", "Sim ou não"],
                    ["criado_desde / criado_ate", "2026-10-01T00:00:00-03:00", "Janela de criação"],
                    ["atualizado_desde", "2026-10-26T00:00:00-03:00", "Sync incremental"],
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
          {canKey
            ? <IntegrationKey perms={keyPerms} />
            : (
              <Panel title="Chave de integração">
                <p className="text-fg-2">Quem administra o MCP cria a chave em <Link className="underline" href="/mcp">MCP → Conexões</Link>, com as permissões Ver cadastros, Ver dados pessoais e Exportar cadastros. A chave aparece uma vez.</p>
              </Panel>
            )}
          <Panel eyebrow="LGPD" title="Antes de ligar o outro sistema">
            <ol className="list-decimal space-y-1.5 pl-4 text-fg-2">
              <li>A chave não vai para print, ticket nem grupo.</li>
              <li>Só dispare mensagem se <span className="mono text-fg">marketing_consent</span> for verdadeiro.</li>
              <li>Cadastro anonimizado não é contato: apague no outro sistema.</li>
              <li>60 chamadas por minuto. Chave vale no máximo 90 dias.</li>
              <li>Em produção, restrinja por IP do n8n ou do CRM.</li>
            </ol>
          </Panel>
          <Panel eyebrow="Chamadas" title="Auditoria">
            <p className="text-fg-2">Cada GET entra em <Link className="underline" href="/mcp/chamadas">MCP → Chamadas</Link>. A lista com contato também entra na auditoria, como o CSV.</p>
          </Panel>
        </div>
      </div>
    </div>
  );
}
