"use client";
// Dados do pagamento como a Pagar.me devolveu (ou simulados), na ficha do pedido.
import { useState } from "react";
import { dateTime } from "@/lib/format";
import { Chip, KV } from "@/components/ui";
import { brl } from "@/lib/loja/types";
import type { PaymentData } from "@/lib/loja/payment-data";

const BRAND: Record<string, string> = { visa: "Visa", mastercard: "Mastercard", amex: "American Express", elo: "Elo", hipercard: "Hipercard" };
const STATUS_PT: Record<string, string> = {
  paid: "pago", pending: "pendente", failed: "falhou", canceled: "cancelado", processing: "processando", refunded: "estornado",
  captured: "capturada", authorized_pending_capture: "autorizada", not_authorized: "não autorizada", waiting_payment: "aguardando pagamento",
  with_error: "com erro", approved: "aprovado", reproved: "reprovado", underpaid: "pago a menor", overpaid: "pago a maior",
};
const pt = (v?: string | null) => (v ? STATUS_PT[v.toLowerCase()] ?? v : "—");
const tone = (v?: string | null) =>
  !v ? "outline" : /paid|captured|approved/.test(v) ? "signal" : /fail|not_authorized|reproved|error|canceled/.test(v) ? "danger" : "warning";
const v = (x: unknown) => (x == null || x === "" ? "—" : String(x));

export function PaymentDataPanel({ data, paymentId }: { data: PaymentData | null; paymentId: string | null }) {
  const [raw, setRaw] = useState(false);
  if (!data) {
    return (
      <section>
        <p className="eyebrow mb-1">Pagar.me</p>
        <p className="text-[12.5px] text-fg-3">
          {paymentId?.startsWith("or_")
            ? "Pedido feito antes de a loja guardar o retorno da Pagar.me. Os dados chegam no próximo aviso da Pagar.me."
            : "Sem dados da Pagar.me neste pedido (pagamento simulado ou ainda não iniciado)."}
        </p>
      </section>
    );
  }
  const sim = data.provider === "simulado";
  const t = data.transaction;
  const c = data.card;
  return (
    <section>
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="eyebrow">{sim ? "Pagamento simulado" : "Pagar.me"}</p>
        <span className="flex items-center gap-1.5">
          {sim && <Chip tone="warning">teste · nada cobrado</Chip>}
          <Chip tone={tone(data.chargeStatus ?? data.orderStatus)}>{pt(data.chargeStatus ?? data.orderStatus)}</Chip>
        </span>
      </div>

      <KV k="Pedido na Pagar.me" v={v(data.orderId)} mono />
      <KV k="Cobrança" v={v(data.chargeId)} mono />
      {data.gatewayId && <KV k="ID no gateway" v={data.gatewayId} mono />}
      <KV k="Valor cobrado" v={data.amountCents != null ? brl(data.amountCents) : "—"} mono />
      {data.paidAmountCents != null && <KV k="Valor pago" v={brl(data.paidAmountCents)} mono />}
      <KV k="Pago em" v={dateTime(data.paidAt)} mono />

      {data.method === "credit_card" ? (
        <>
          <KV k="Cartão" v={c ? `${BRAND[(c.brand ?? "").toLowerCase()] ?? v(c.brand)}${c.lastFour ? ` •••• ${c.lastFour}` : ""}` : "—"} mono />
          {c?.firstSix && <KV k="BIN (6 primeiros)" v={c.firstSix} mono />}
          {c?.holderName && <KV k="Nome no cartão" v={c.holderName} />}
          {c?.expMonth && c?.expYear && <KV k="Validade" v={`${String(c.expMonth).padStart(2, "0")}/${String(c.expYear).slice(-2)}`} mono />}
          <KV k="Parcelas" v={data.installments ? `${data.installments}x` : "—"} mono />
          {data.statementDescriptor && <KV k="Nome na fatura" v={data.statementDescriptor} mono />}
        </>
      ) : (
        <>
          <KV k="QR válido até" v={dateTime(data.pix?.expiresAt)} mono />
          {data.pix?.endToEndId && <KV k="ID do Pix (E2E)" v={data.pix.endToEndId} mono />}
          {data.pix?.payerName && <KV k="Quem pagou" v={data.pix.payerName} />}
          {data.pix?.payerDocument && <KV k="Documento de quem pagou" v={data.pix.payerDocument} mono />}
          {data.pix?.payerBank && <KV k="Banco" v={data.pix.payerBank} />}
        </>
      )}

      {t && (
        <>
          <p className="eyebrow mb-1 mt-3">Transação</p>
          <KV k="Status" v={<Chip tone={tone(t.status)}>{pt(t.status)}</Chip>} />
          {t.id && <KV k="ID da transação" v={t.id} mono />}
          {t.acquirerName && <KV k="Adquirente" v={t.acquirerName} />}
          {t.acquirerMessage && <KV k="Mensagem da operadora" v={t.acquirerMessage} />}
          {t.acquirerReturnCode && <KV k="Código de retorno" v={t.acquirerReturnCode} mono />}
          {t.authCode && <KV k="Código de autorização" v={t.authCode} mono />}
          {t.nsu && <KV k="NSU" v={t.nsu} mono />}
          {t.tid && <KV k="TID" v={t.tid} mono />}
          {t.antifraud && <KV k="Antifraude" v={`${pt(t.antifraud.status)}${t.antifraud.provider ? ` · ${t.antifraud.provider}` : ""}${t.antifraud.message ? ` · ${t.antifraud.message}` : ""}`} />}
          {!!t.errors?.length && <KV k="Erros" v={<span className="text-danger">{t.errors.join(" · ")}</span>} />}
        </>
      )}

      {!!data.events?.length && (
        <>
          <p className="eyebrow mb-1 mt-3">Avisos e consultas</p>
          <ul className="space-y-1">
            {[...data.events].reverse().map((e, i) => (
              <li key={i} className="flex items-center justify-between gap-3 text-[12.5px]">
                <span className="mono min-w-0 truncate text-fg-2">{e.type}</span>
                <span className="flex shrink-0 items-center gap-2">
                  {e.status && <span className="text-fg-3">{pt(e.status)}</span>}
                  <span className="mono text-fg-3">{dateTime(e.at)}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="text-[11.5px] text-fg-3">Atualizado {dateTime(data.updatedAt)}</span>
        <button type="button" onClick={() => setRaw((x) => !x)} className="text-[12px] text-fg-2 underline-offset-2 hover:underline">
          {raw ? "Esconder dados brutos" : "Ver dados brutos"}
        </button>
      </div>
      {raw && <pre className="mono mt-2 max-h-72 overflow-auto rounded-sm border border-line bg-bg p-2 text-[11px] leading-relaxed text-fg-2">{JSON.stringify(data, null, 2)}</pre>}
    </section>
  );
}
