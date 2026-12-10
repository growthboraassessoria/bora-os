"use client";
// Ficha do carrinho no painel da direita: contato, peças, valores, etapa, origem, link de recuperação e contato.
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Copy, Eye, MessageCircle, X } from "lucide-react";
import { ago, dateTime } from "@/lib/format";
import { Button, Chip, KV, cx } from "@/components/ui";
import { brl } from "@/lib/loja/types";
import { CART_SIT, cartSit, cartValue, originLabel, STEPS, type SafeCheckout } from "@/lib/loja/carts";
import { markCartContacted, revealCart, whatsappCart } from "./actions";

const PAY: Record<string, string> = { pix: "Pix", card: "Cartão", boleto: "Boleto" };

export function CartInspector({ cart: c, recoveryUrl, closeHref, imageBase, perms }: { cart: SafeCheckout; recoveryUrl: string; closeHref: string; imageBase: string; perms: { pii: boolean } }) {
  const [pii, setPii] = useState<{ email: string | null; phone: string | null; cpf: string | null } | null>(null);
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  const st = CART_SIT[cartSit(c)];
  const reached = STEPS.findIndex((s) => s.id === c.step);
  const B = { ...c, ...(pii ?? {}) };

  const reveal = () => start(async () => {
    const r = await revealCart(c.id);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setPii(r.data!);
  });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(recoveryUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setMsg({ ok: false, text: "Não deu para copiar. Selecione o link e copie." });
    }
  };
  const whatsapp = () => {
    // A janela abre antes da ação terminar (navegadores bloqueiam pop-up depois de await).
    const w = window.open("about:blank", "_blank");
    start(async () => {
      setMsg(null);
      const r = await whatsappCart(c.id);
      if (!r.ok) {
        w?.close();
        return setMsg({ ok: false, text: r.error });
      }
      if (w) w.location.href = r.data!.url;
      else window.location.href = r.data!.url;
      setMsg({ ok: true, text: "WhatsApp aberto. Depois de falar com a pessoa, marque como contatado." });
    });
  };
  const contacted = () => start(async () => {
    setMsg(null);
    const r = await markCartContacted(c.id);
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setMsg({ ok: true, text: "Marcado como contatado." });
    router.refresh();
  });

  return (
    <aside className="flex h-full w-full flex-col border-l border-line bg-surface md:w-[420px]" aria-label="Ficha do carrinho">
      <header className="border-b border-line px-4 pb-3 pt-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="eyebrow">Carrinho · {dateTime(c.createdAt)}</p>
            <h2 className="mt-1 truncate text-[20px] font-semibold">{c.name || "Sem nome"}</h2>
            <p className="num text-fg-2">{brl(cartValue(c))} · {c.itemCount} {c.itemCount === 1 ? "peça" : "peças"}</p>
          </div>
          <Link href={closeHref} scroll={false} className="press grid h-10 w-10 shrink-0 place-items-center rounded-full text-fg-3 hover:bg-surface-2 hover:text-fg max-md:bg-surface-3" aria-label="Fechar"><X size={18} /></Link>
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          <Chip tone={st.tone}>{st.label}</Chip>
          {c.couponCode && <Chip tone="outline">{c.couponCode}</Chip>}
          {c.paymentMethod && <Chip tone="outline">{PAY[c.paymentMethod] ?? c.paymentMethod}</Chip>}
        </div>
      </header>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
        <section>
          <p className="eyebrow mb-2">Etapa alcançada</p>
          <ol className="grid grid-cols-4 gap-1">
            {STEPS.map((s, i) => (
              <li key={s.id}>
                <span className={cx("block h-1.5 rounded-xs", i <= reached ? "bg-active" : "bg-surface-3")} />
                <span className={cx("mono mt-1 block text-[10px] uppercase tracking-[0.06em]", i <= reached ? "text-fg" : "text-fg-3")}>{s.label}</span>
              </li>
            ))}
          </ol>
        </section>

        <section>
          <div className="mb-1 flex items-center justify-between">
            <p className="eyebrow">Contato</p>
            {perms.pii && !pii && (c.email || c.phone || c.cpf) && <button onClick={reveal} disabled={busy} className="eyebrow flex items-center gap-1 hover:text-fg"><Eye size={12} /> revelar</button>}
          </div>
          <KV k="Nome" v={c.name ?? "—"} />
          <KV k="E-mail" v={B.email ?? "—"} />
          <KV k="Celular" v={B.phone ?? "—"} mono />
          <KV k="CPF" v={B.cpf ?? "—"} mono />
          {pii && <p className="mt-1 text-[11.5px] text-fg-3">Dados revelados. Registrado na auditoria.</p>}
        </section>

        <section>
          <p className="eyebrow mb-2">Peças</p>
          <ul className="grid gap-2">
            {c.lines.map((i, n) => (
              <li key={`${i.variantId}-${n}`} className="flex items-center gap-3 rounded-sm border border-line p-2">
                {imageBase && i.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={/^https:\/\//.test(i.image) ? i.image : `${imageBase}${i.image.replace("-1600", "-800")}`} alt="" className="h-12 w-12 shrink-0 rounded-xs bg-surface-3 object-cover" />
                ) : <span className="h-12 w-12 shrink-0 rounded-xs bg-surface-3" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{i.name}</span>
                  <span className="text-fg-3">{i.variantLabel} · {i.quantity}× {brl(i.unitCents)}</span>
                </span>
                {i.size && <span className="mono grid h-8 min-w-8 place-items-center rounded-xs bg-signal px-1.5 text-[13px] font-semibold text-signal-ink">{i.size}</span>}
              </li>
            ))}
            {!c.lines.length && <li className="text-fg-3">Sacola vazia.</li>}
          </ul>
        </section>

        <section>
          <p className="eyebrow mb-1">Valores</p>
          <KV k="Subtotal" v={brl(c.subtotalCents)} mono />
          <KV k="Total" v={<strong>{brl(cartValue(c))}</strong>} mono />
          <KV k="Cupom" v={c.couponCode ?? "—"} mono />
          <KV k="Pagamento escolhido" v={c.paymentMethod ? PAY[c.paymentMethod] ?? c.paymentMethod : "—"} />
        </section>

        <section>
          <p className="eyebrow mb-1">Origem</p>
          <KV k="Origem" v={originLabel(c.utm)} />
          {(c.utm.utm_campaign || c.utm.campaign) && <KV k="Campanha" v={c.utm.utm_campaign || c.utm.campaign} />}
          {(c.utm.utm_content || c.utm.content) && <KV k="Conteúdo" v={c.utm.utm_content || c.utm.content} />}
        </section>

        <section>
          <p className="eyebrow mb-1">Linha do tempo</p>
          <KV k="Criado" v={dateTime(c.createdAt)} mono />
          <KV k="Última atividade" v={`${dateTime(c.updatedAt)} · ${ago(c.updatedAt)}`} mono />
          {c.contactedAt && <KV k="Contatado" v={`${dateTime(c.contactedAt)}${c.contactedBy ? ` · ${c.contactedBy}` : ""}`} />}
          {c.recoveredAt && <KV k="Abriu o link" v={dateTime(c.recoveredAt)} mono />}
          {c.orderId && <KV k="Pedido" v={<Link href={`/loja/pedidos?id=${c.orderId}`} className="underline-offset-2 hover:underline">abrir pedido →</Link>} />}
        </section>

        <section>
          <p className="eyebrow mb-2">Recuperar</p>
          {recoveryUrl ? (
            <div className="flex items-center gap-1.5 rounded-sm border border-line-strong bg-bg p-1.5 pl-2.5">
              <span className="mono min-w-0 flex-1 truncate text-[11px] text-fg-2" title={recoveryUrl}>{recoveryUrl.replace(/^https?:\/\//, "")}</span>
              <Button variant="ghost" onClick={copy} aria-label="Copiar link">{copied ? <><Check size={13} /> Copiado</> : <><Copy size={13} /> Copiar</>}</Button>
            </div>
          ) : (
            <p className="text-fg-3">Configure LOJA_PUBLIC_URL no OS para gerar o link de recuperação.</p>
          )}
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Button variant="primary" onClick={whatsapp} disabled={busy || !perms.pii || !c.phone || !recoveryUrl}
              title={!perms.pii ? "Mostra o celular: precisa da permissão de dados pessoais." : !c.phone ? "Sem celular neste carrinho." : undefined}>
              <MessageCircle size={14} /> Chamar no WhatsApp
            </Button>
            <Button onClick={contacted} disabled={busy}>{c.contactedAt ? "Marcar de novo como contatado" : "Marcar como contatado"}</Button>
          </div>
          {!perms.pii && c.phone && <p className="mt-1.5 text-[11.5px] text-fg-3">O WhatsApp mostra o celular da pessoa, então pede a permissão de dados pessoais.</p>}
        </section>
        {msg && <p className={msg.ok ? "text-fg-2" : "text-danger"}>{msg.text}</p>}
      </div>
    </aside>
  );
}
