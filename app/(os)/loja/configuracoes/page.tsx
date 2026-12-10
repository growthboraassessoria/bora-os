import { requirePerm } from "@/lib/auth";
import { ago, dateTime } from "@/lib/format";
import { PageHead, Panel, Chip, Empty, KV } from "@/components/ui";
import { lojaMode, lojaUrl } from "@/lib/loja/store";
import { getSettings } from "@/lib/loja/settings";
import { LojaError, ModeChip } from "../parts";
import { MessageForm, PasswordForm, StatusSwitch } from "./Forms";

export const metadata = { title: "Loja · Configurações" };

export default async function Configuracoes() {
  const a = await requirePerm("loja.dashboard.read");
  const mode = lojaMode();
  let s;
  try {
    s = await getSettings();
  } catch (e) {
    return <LojaError error={e} />;
  }
  const canEdit = a.perms.has("loja.catalog.manage");
  const closed = s?.status === "password";
  const url = lojaUrl();

  return (
    <div className="p-4 md:p-6">
      <PageHead eyebrow="Loja · Configurações" title="Configurações da loja"
        desc="Abra a loja para todo mundo ou feche com senha (pré-lançamento, venda fechada para a equipe). As mudanças pedem o código do autenticador e ficam na auditoria."
        right={<ModeChip mode={mode} />} />

      {!s ? (
        <div className="rounded-md border border-line bg-surface">
          <Empty title="Disponível só com a loja ligada ao banco.">No modo local (LOJA_LOCAL_DIR) a loja de teste fica sempre aberta.</Empty>
        </div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-3">
          <Panel eyebrow="Acesso" title="Status da loja" className="xl:col-span-2"
            right={<Chip tone={closed ? "warning" : "signal"}>{closed ? "Fechada com senha" : "Aberta"}</Chip>}>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="num text-[28px] font-medium leading-none tracking-tight">{closed ? "Fechada com senha" : "Aberta"}</p>
                <p className="mt-2 max-w-xl text-fg-2">
                  {closed
                    ? "Quem entra na loja vê a página de senha. Com a senha certa, a pessoa navega e compra normalmente."
                    : "Qualquer pessoa entra, navega e compra."}
                </p>
              </div>
              {canEdit && <StatusSwitch closed={closed} hasPassword={s.hasPassword} />}
            </div>
            <p className="mt-4 rounded-sm border border-line px-3 py-2 text-[12px] text-fg-3">
              A loja confere o status com até 15 segundos de atraso (cache). Depois de abrir ou fechar, espere alguns segundos antes de testar{url ? <> em <a href={url} target="_blank" rel="noreferrer" className="mono text-fg-2 underline-offset-2 hover:underline">{url.replace(/^https:\/\//, "")}</a></> : null}.
            </p>
          </Panel>

          <Panel eyebrow="Registro" title="Última alteração">
            <KV k="Quem alterou" v={s.updatedBy ?? "—"} />
            <KV k="Quando" v={s.updatedAt ? `${dateTime(s.updatedAt)} · ${ago(s.updatedAt)}` : "—"} mono />
            <KV k="Senha" v={s.hasPassword ? "definida" : "não definida"} />
            <KV k="Versão da senha" v={String(s.passwordVersion)} mono />
            <p className="mt-2 text-[11.5px] text-fg-3">A versão sobe a cada troca de senha. Quem entrou com uma senha antiga precisa digitar a nova.</p>
          </Panel>

          <Panel eyebrow="Senha" title={s.hasPassword ? "Trocar a senha" : "Criar a senha"} className="xl:col-span-2">
            {canEdit ? <PasswordForm hasPassword={s.hasPassword} closed={closed} /> : <p className="text-fg-3">Só quem tem a permissão de catálogo da loja altera a senha.</p>}
          </Panel>

          <Panel eyebrow="Página de senha" title="Mensagem">
            {canEdit ? <MessageForm initial={s.message} /> : <p className="text-fg-2">{s.message}</p>}
          </Panel>
        </div>
      )}
    </div>
  );
}
