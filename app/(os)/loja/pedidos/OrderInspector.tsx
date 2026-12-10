"use client";
// Ficha do pedido no painel da direita: comprador, peças, valores, pagamento, retirada, ações e histórico.
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, X } from "lucide-react";
import { dateTime } from "@/lib/format";
import { Button, Chip, KV, cx, inputCls } from "@/components/ui";
import { useStepUp } from "@/components/useStepUp";
import { brl, EVENT_LABEL, METHOD, PROVIDER, STATUS, type SafeOrder } from "@/lib/loja/types";
import { addOrderNote, cancelOrder, confirmPickup, markPaid, refundOrder, revealBuyer, undoPickup } from "../actions";
import type { ActionResult } from "@/lib/errors";
import type { Flow } from "@/lib/loja/etapas";
import { PaymentChip, StageTimeline, stageLabel } from "@/components/loja/Stage";
import { advanceOrder, undoStage } from "./etapas-actions";
import { PaymentDataPanel } from "@/components/loja/PaymentData";
import { OrderGeoPanel } from "@/components/loja/OrderGeoPanel";

type Perms = { pii: boolean; manage: boolean; pickup: boolean };
type Act = { id: string; label: string; hint: string; placeholder: string; required: boolean; variant: "primary" | "secondary" | "danger"; run: (text: string) => Promise<ActionResult<unknown>> };

export function OrderInspector({ order: o, flow, perms, closeHref, imageBase }: { order: SafeOrder; flow: Flow; perms: Perms; closeHref: string; imageBase: string }) {
  const [pii, setPii] = useState<{ cpf: string; email: string; phone: string; pickupCpf: string | null; pickupPhone: string | null } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const stepUp = useStepUp();

  // Etapas: avançar é um clique; desfazer pede o motivo.
  const [undoOpen, setUndoOpen] = useState(false);
  const [undoText, setUndoText] = useState("");
  const stage = (run: () => Promise<ActionResult<unknown>>, label: string) => start(async () => {
    setMsg(null);
    const r = await run();
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setMsg({ ok: true, text: `${label}: feito.` });
    setUndoOpen(false);
    setUndoText("");
    router.refresh();
  });

  const reveal = () => start(async () => {
    const r = await revealBuyer(o.id);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setPii(r.data!);
  });

  const acts: Act[] = [];
  if (perms.pickup && o.status === "paid")
    acts.push({ id: "pickup", label: "Confirmar retirada", hint: flow.station === "pronto" ? "Confira o documento com foto antes de entregar." : "Confira o documento com foto antes de entregar. As etapas que faltaram ficam como “pulou” na linha.", placeholder: "Observação (opcional): ex. trocou M por G", required: false, variant: flow.station === "pronto" || !perms.manage ? "primary" : "secondary", run: (t) => confirmPickup(o.id, t) });
  if (perms.manage && (o.status === "pending" || (o.status === "canceled" && !o.refundedAt)))
    acts.push({ id: "pay", label: "Dar baixa no pagamento", hint: "Use só quando o pagamento caiu e a loja não recebeu o aviso. Pede o código do autenticador.", placeholder: "Como conferiu: ex. Pix no extrato às 10h12", required: true, variant: "secondary", run: (t) => markPaid(o.id, t) });
  if (perms.manage && o.status === "delivered")
    acts.push({ id: "undo", label: "Desfazer retirada", hint: "Volta o pedido para “a retirar”.", placeholder: "Motivo", required: true, variant: "secondary", run: (t) => undoPickup(o.id, t) });
  if (perms.manage && (o.status === "pending" || o.status === "paid"))
    acts.push({ id: "cancel", label: "Cancelar pedido", hint: o.status === "paid" ? "As peças voltam para a grade. O estorno é feito no painel da Pagar.me; depois registre o reembolso aqui." : "As peças voltam para a grade.", placeholder: "Motivo do cancelamento", required: true, variant: "danger", run: (t) => cancelOrder(o.id, t) });
  if (perms.manage && o.paidAt && (o.status === "paid" || o.status === "delivered" || o.status === "canceled"))
    acts.push({ id: "refund", label: "Registrar reembolso", hint: "Faça o estorno no painel da Pagar.me e registre aqui. Pago e não retirado: as peças voltam para a grade.", placeholder: "Motivo e ID do estorno", required: true, variant: "danger", run: (t) => refundOrder(o.id, t) });
  if (perms.manage || perms.pickup)
    acts.push({ id: "note", label: "Adicionar nota", hint: "Fica no histórico do pedido.", placeholder: "Nota", required: true, variant: "secondary", run: (t) => addOrderNote(o.id, t) });

  const submit = (a: Act) => start(async () => {
    setMsg(null);
    if (a.required && text.trim().length < 3) return setMsg({ ok: false, text: "Escreva o motivo (pelo menos 3 letras)." });
    const r = await a.run(text);
    if (stepUp(r)) return;
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setMsg({ ok: true, text: `${a.label}: feito.` });
    setOpen(null);
    setText("");
    router.refresh();
  });

  const B = { ...o, ...(pii ?? {}) };
  const items = o.items.reduce((n, i) => n + i.quantity, 0);

  return (
    <aside className="flex h-full w-full flex-col border-l border-line bg-surface md:w-[420px]" aria-label="Ficha do pedido">
      <header className="border-b border-line px-4 pb-3 pt-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="eyebrow">Pedido #{o.number} · {dateTime(o.createdAt)}</p>
            <h2 className="mono mt-1 text-[22px] font-semibold tracking-wider">{o.code}</h2>
            <p className="truncate text-fg-2">{o.name}</p>
          </div>
          <Link href={closeHref} scroll={false} className="press grid h-10 w-10 shrink-0 place-items-center rounded-full text-fg-3 hover:bg-surface-2 hover:text-fg max-md:bg-surface-3" aria-label="Fechar"><X size={18} /></Link>
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          <Chip tone={STATUS[o.status].tone}>{STATUS[o.status].label}</Chip>
          <Chip tone="outline">{METHOD[o.paymentMethod]}</Chip>
          <Chip tone="outline">{items} {items === 1 ? "peça" : "peças"}</Chip>
          {o.couponCode && <Chip tone="outline">{o.couponCode}</Chip>}
          {o.needsAttention && <Chip tone="danger">atenção</Chip>}
        </div>
      </header>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overflow-x-hidden px-4 py-4">
        <section aria-label="Linha do processo">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="eyebrow">Linha do processo</p>
            <span className="flex items-center gap-1.5"><span className="eyebrow">pagamento</span><PaymentChip flow={flow} /></span>
          </div>
          <StageTimeline flow={flow} />
          {perms.manage && (flow.next || flow.canUndo) && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {flow.next && (
                <Button variant="primary" disabled={busy} onClick={() => stage(() => advanceOrder(o.id, flow.next!.action), flow.next!.label)}>
                  {busy ? "Salvando…" : flow.next.label}
                </Button>
              )}
              {flow.canUndo && (
                <Button variant={undoOpen ? "secondary" : "ghost"} disabled={busy} onClick={() => { setUndoOpen(!undoOpen); setUndoText(""); setMsg(null); }} aria-expanded={undoOpen}>
                  Desfazer última etapa
                </Button>
              )}
            </div>
          )}
          {perms.manage && !flow.exception && flow.station === "recebido" && <p className="mt-2 text-[11.5px] text-fg-3">A linha anda depois do pagamento aprovado.</p>}
          {!flow.exception && flow.fulfillment === "pickup" && flow.station && flow.station !== "recebido" && flow.station !== "retirado" && (perms.pickup || perms.manage) && (
            <p className="mt-2 text-[11.5px] text-fg-3">A retirada no evento se confirma em “Confirmar retirada” (Ações), com documento.{flow.station !== "pronto" ? " As etapas que faltarem ficam como “pulou”." : ""}</p>
          )}
          {undoOpen && (
            <div className="mt-2 space-y-2 rounded-sm border border-line-strong bg-bg p-3">
              <p className="text-fg-2">Volta o pedido de “{stageLabel(flow)}” para a etapa anterior. Fica no histórico.</p>
              <textarea value={undoText} onChange={(e) => setUndoText(e.target.value)} rows={2} maxLength={500} placeholder="Motivo: ex. separado com o tamanho errado" className={cx(inputCls, "h-auto py-2")} autoFocus />
              <div className="flex justify-end gap-1.5">
                <Button variant="ghost" onClick={() => setUndoOpen(false)}>Voltar</Button>
                <Button onClick={() => (undoText.trim().length < 3 ? setMsg({ ok: false, text: "Escreva o motivo (pelo menos 3 letras)." }) : stage(() => undoStage(o.id, undoText), "Etapa desfeita"))} disabled={busy}>{busy ? "Salvando…" : "Desfazer etapa"}</Button>
              </div>
            </div>
          )}
          {msg && (undoOpen || !open) && <p className={cx("mt-2", msg.ok ? "text-fg-2" : "text-danger")}>{msg.text}</p>}
        </section>

        <section>
          <div className="mb-1 flex items-center justify-between">
            <p className="eyebrow">Comprador</p>
            {perms.pii && !pii && <button onClick={reveal} disabled={busy} className="eyebrow flex items-center gap-1 hover:text-fg"><Eye size={12} /> revelar</button>}
          </div>
          <KV k="Nome" v={o.name} />
          <KV k="CPF" v={B.cpf} mono />
          <KV k="E-mail" v={B.email} />
          <KV k="Telefone" v={B.phone} mono />
          {pii && <p className="mt-1 text-[11.5px] text-fg-3">Dados revelados. Registrado na auditoria.</p>}
        </section>

        <section>
          <p className="eyebrow mb-1">Quem retira</p>
          {o.pickupName ? (
            <>
              <KV k="Nome" v={o.pickupName} />
              <KV k="CPF" v={B.pickupCpf ?? "—"} mono />
              <KV k="Celular" v={B.pickupPhone ?? "—"} mono />
              <p className="mt-1 text-[11.5px] text-fg-3">Indicado pelo comprador no checkout.</p>
            </>
          ) : (
            <p className="text-fg-2">O próprio comprador.</p>
          )}
        </section>

        <section>
          <p className="eyebrow mb-2">Peças</p>
          <ul className="grid grid-cols-1 gap-2">
            {o.items.map((i) => (
              <li key={i.variantId} className="flex items-center gap-3 rounded-sm border border-line p-2">
                {imageBase && i.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`${imageBase}${i.image.replace("-1600", "-800")}`} alt="" className="h-12 w-12 shrink-0 rounded-xs bg-surface-3 object-cover" />
                ) : <span className="h-12 w-12 shrink-0 rounded-xs bg-surface-3" />}
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 font-medium break-words" title={i.name}>{i.name}</span>
                  <span className="text-fg-3">{i.variantLabel} · {i.quantity}× {brl(i.unitCents)}</span>
                </span>
                <span className="mono grid h-8 min-w-8 max-w-[40%] shrink-0 place-items-center truncate rounded-xs bg-signal px-1.5 text-[13px] font-semibold text-signal-ink" title={i.size}>{i.size}</span>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <p className="eyebrow mb-1">Valores e pagamento</p>
          <KV k="Subtotal" v={brl(o.subtotalCents)} mono />
          {o.discountCents > 0 && <KV k={`Descontos${o.couponCode ? ` (${o.couponCode} + Pix)` : ""}`} v={`− ${brl(o.discountCents)}`} mono />}
          <KV k="Total" v={<strong>{brl(o.totalCents)}</strong>} mono />
          <KV k="Forma" v={`${METHOD[o.paymentMethod]} · ${PROVIDER(o.paymentProvider)}`} />
          <KV k="ID do pagamento" v={o.paymentId ?? "—"} mono />
          <KV k="Pago em" v={dateTime(o.paidAt)} mono />
          {o.status === "pending" && <KV k="Reserva vence" v={dateTime(o.expiresAt)} mono />}
          {o.canceledAt && <KV k="Cancelado em" v={dateTime(o.canceledAt)} mono />}
          {o.refundedAt && <KV k="Reembolso em" v={dateTime(o.refundedAt)} mono />}
        </section>

        <PaymentDataPanel data={o.paymentData ?? null} paymentId={o.paymentId} />

        <OrderGeoPanel geo={o.geo ?? null} />

        <section>
          <p className="eyebrow mb-1">Retirada no evento</p>
          {o.status === "delivered" ? (
            <>
              <KV k="Retirado em" v={dateTime(o.pickedUpAt)} mono />
              <KV k="Entregue por" v={o.pickedUpBy ?? "—"} />
            </>
          ) : (
            <p className={cx("rounded-sm border px-3 py-2", o.status === "paid" ? "border-signal/40 bg-signal-soft" : "border-line text-fg-3")}>
              {o.status === "paid" ? "Pago. Pode entregar as peças com documento com foto." : o.status === "pending" ? "Aguardando pagamento. Não entregar." : "Pedido sem entrega."}
            </p>
          )}
        </section>

        {acts.length > 0 && (
          <section>
            <p className="eyebrow mb-2">Ações</p>
            <div className="flex flex-wrap gap-1.5">
              {acts.map((a) => (
                <Button key={a.id} variant={open === a.id ? "secondary" : a.variant} onClick={() => { setOpen(open === a.id ? null : a.id); setText(""); setMsg(null); }} aria-expanded={open === a.id}>
                  {a.label}
                </Button>
              ))}
            </div>
            {acts.filter((a) => a.id === open).map((a) => (
              <div key={a.id} className="mt-2 space-y-2 rounded-sm border border-line-strong bg-bg p-3">
                <p className="text-fg-2">{a.hint}</p>
                <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={500} placeholder={a.placeholder} className={cx(inputCls, "h-auto py-2")} autoFocus />
                <div className="flex justify-end gap-1.5">
                  <Button variant="ghost" onClick={() => setOpen(null)}>Voltar</Button>
                  <Button variant={a.variant} onClick={() => submit(a)} disabled={busy}>{busy ? "Salvando…" : a.label}</Button>
                </div>
              </div>
            ))}
          </section>
        )}
        {msg && open && <p className={msg.ok ? "text-fg-2" : "text-danger"}>{msg.text}</p>}

        <section>
          <p className="eyebrow mb-2">Histórico</p>
          <ol className="relative ml-1.5 border-l border-line">
            {[...o.events].reverse().map((e, n) => (
              <li key={`${e.at}-${n}`} className="relative pb-3 pl-4 last:pb-0">
                <span className={cx("absolute -left-[4.5px] top-1.5 h-2 w-2 rounded-full", e.kind === "picked_up" || e.kind === "paid" ? "bg-signal" : e.kind === "canceled" || e.kind === "refunded" || e.kind === "attention" ? "bg-danger" : "bg-fg-3")} />
                <p className="flex items-baseline justify-between gap-2">
                  <span className="font-medium">{EVENT_LABEL[e.kind]}</span>
                  <span className="mono shrink-0 text-[10.5px] text-fg-3">{dateTime(e.at)}</span>
                </p>
                <p className="text-fg-3">{e.actor}{e.note ? ` · ${e.note}` : ""}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </aside>
  );
}
