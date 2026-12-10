import { requirePerm } from "@/lib/auth";
import { ago, dateTime } from "@/lib/format";
import { PageHead, Panel, Chip, KV } from "@/components/ui";
import { lojaMode } from "@/lib/loja/store";
import { getGatewayStatus, getPaymentRules } from "@/lib/loja/settings";
import { paymentSentence } from "@/lib/loja/payment-rules";
import { LojaError, ModeChip } from "../parts";
import { RulesForm } from "./RulesForm";

export const metadata = { title: "Loja · Pagar.me" };

const Yes = ({ on, yes = "configurada", no = "faltando" }: { on: boolean; yes?: string; no?: string }) => <Chip tone={on ? "signal" : "warning"}>{on ? yes : no}</Chip>;

export default async function Pagarme() {
  const a = await requirePerm("loja.dashboard.read");
  const mode = lojaMode();
  let info, status;
  try {
    [info, status] = await Promise.all([getPaymentRules(), getGatewayStatus()]);
  } catch (e) {
    return <LojaError error={e} />;
  }
  const canEdit = a.perms.has("loja.catalog.manage");
  const live = status?.gateway === "pagarme";

  return (
    <div className="p-4 md:p-6">
      <PageHead eyebrow="Loja · Pagar.me" title="Regras de pagamento"
        desc="Pix, cartão, parcelas e bandeiras da BORA Store. A loja aplica as regras em até 15 segundos, no checkout, na vitrine e na cobrança da Pagar.me. As mudanças pedem o código do autenticador e ficam na auditoria."
        right={<ModeChip mode={mode} />} />

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel eyebrow="Regras" title="Formas de pagamento" className="xl:col-span-2">
          <RulesForm initial={info.rules} canEdit={canEdit} />
        </Panel>

        <div className="grid content-start gap-4">
          <Panel eyebrow="Conexão" title="Pagar.me"
            right={status ? <Chip tone={live ? "signal" : "warning"}>{live ? "Cobrança real" : "Simulado"}</Chip> : <Chip tone="outline">sem leitura</Chip>}>
            {status ? (
              <>
                <KV k="Chave secreta (servidor)" v={<Yes on={status.secretKey} />} />
                <KV k="Chave pública (cartão)" v={<Yes on={status.publicKey} />} />
                <KV k="Webhook com senha" v={<Yes on={status.webhook} />} />
                <KV k="Faixa de demonstração" v={<Chip tone={status.demo ? "warning" : "outline"}>{status.demo ? "ligada" : "desligada"}</Chip>} />
                <p className="mt-3 text-[11.5px] text-fg-3">
                  {live
                    ? "Pagamentos cobrados de verdade pela Pagar.me."
                    : status.demo
                      ? "Com a faixa de demonstração ligada, nada é cobrado, mesmo com a chave cadastrada. Desligar é na Vercel da loja (NEXT_PUBLIC_SALES_DEMO)."
                      : "Sem a chave secreta, a loja usa o pagamento simulado."}
                </p>
              </>
            ) : (
              <p className="text-fg-3">Não consegui ler o estado na loja. Confira LOJA_PUBLIC_URL no OS e se a loja está no ar.</p>
            )}
            <p className="mt-3 text-[11.5px] text-fg-3">As chaves ficam só na Vercel da loja. Este painel nunca mostra nem guarda chave.</p>
          </Panel>

          <Panel eyebrow="Resumo" title="O que o cliente vê">
            <p className="text-fg-2">{paymentSentence(info.rules)}.</p>
            <KV k="Última alteração" v={info.updatedAt ? `${dateTime(info.updatedAt)} · ${ago(info.updatedAt)}` : info.saved ? "—" : "padrão da loja"} mono />
            <KV k="Quem alterou" v={info.updatedBy ?? "—"} />
          </Panel>
        </div>
      </div>
    </div>
  );
}
