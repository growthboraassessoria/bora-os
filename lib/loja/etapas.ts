// Etapas do pedido (linha de processo). Uma fonte de verdade para a lista, a ficha, a linha do topo e o modo local.
// Mesmas regras de loja.set_order_stage (supabase/migrations/0031_loja_etapas.sql). Na loja, a cópia para o cliente é lib/etapas.ts.
// Serve para servidor e navegador (sem imports de servidor).
//
// Como a etapa é calculada: cada pedido fica na estação da última etapa concluída, esperando a próxima.
//   Recebido      → criado, aguardando pagamento (status pending)
//   Pagamento     → pagamento aprovado (paid_at), aguardando processamento
//   Processamento → processing_at
//   Separação     → packed_at
//   Pronto/Envio  → shipped_at (pronto para retirada, ou enviado quando há frete)
//   Retirado      → status delivered (picked_up_at)
// Etapa sem data antes de uma concluída = "pulou" (ex.: retirada no balcão direto do pago).
// Cancelado, estornado, expirado e pagamento recusado saem da linha e vão para a faixa de exceções.
import type { LOrder } from "./types";

export type StationId = "recebido" | "pagamento" | "processamento" | "separacao" | "pronto" | "retirado";
export type ExceptionId = "recusado" | "expirado" | "cancelado" | "estornado";
/** O que o OS pede para o banco (p_stage de loja.set_order_stage). */
export type StageAction = "processing" | "packed" | "shipped" | "delivered" | "back";
export type Fulfillment = "pickup" | "shipping";

export const STATION_ORDER: StationId[] = ["recebido", "pagamento", "processamento", "separacao", "pronto", "retirado"];

type Station = {
  id: StationId;
  /** Nome da estação na linha. */
  label: string;
  /** Estado do pedido parado nela (o que já aconteceu). */
  state: string;
  /** O que ele espera. */
  waits: string;
  /** Acima disso, o pedido parado aqui está atrasado (âmbar). null = sem alerta. */
  limitH: number | null;
};

export function stations(f: Fulfillment | "mixed" = "pickup"): Station[] {
  const ship = f === "shipping";
  const both = f === "mixed";
  return [
    { id: "recebido", label: "Recebido", state: "Pedido recebido", waits: "aguarda pagamento", limitH: null },
    { id: "pagamento", label: "Pagamento", state: "Pagamento aprovado", waits: "a processar", limitH: 24 },
    { id: "processamento", label: "Processamento", state: "Em processamento", waits: "a separar", limitH: 24 },
    { id: "separacao", label: "Separação", state: "Separado", waits: ship ? "a enviar" : both ? "a liberar" : "a liberar p/ retirada", limitH: 48 },
    { id: "pronto", label: both ? "Envio / Retirada" : ship ? "Envio" : "Retirada pronta", state: ship ? "Enviado" : both ? "Enviado / pronto" : "Pronto para retirada", waits: ship ? "a entregar" : both ? "a entregar / retirar" : "a retirar no evento", limitH: ship ? 24 * 7 : null },
    { id: "retirado", label: both ? "Entregue" : ship ? "Entregue" : "Retirado", state: ship ? "Entregue" : both ? "Retirado / entregue" : "Retirado", waits: "concluído", limitH: null },
  ];
}

export const EXCEPTIONS: { id: ExceptionId; label: string; hint: string }[] = [
  { id: "recusado", label: "Pagamento recusado", hint: "Cartão não aprovado no checkout; peças voltaram para a grade." },
  { id: "expirado", label: "Expirado", hint: "Prazo do Pix ou do cartão terminou sem pagamento." },
  { id: "cancelado", label: "Cancelado", hint: "Cancelado pela equipe. Se já estava pago, falta registrar o estorno." },
  { id: "estornado", label: "Estornado", hint: "Reembolso registrado." },
];

export type PaymentState = "aguardando" | "aprovado" | "recusado" | "expirado" | "estornado" | "a_estornar" | "nao_pago";
export const PAYMENT: Record<PaymentState, { label: string; tone: "signal" | "outline" | "danger" | "warning" | "neutral" }> = {
  aguardando: { label: "Aguardando", tone: "outline" },
  aprovado: { label: "Aprovado", tone: "signal" },
  recusado: { label: "Recusado", tone: "danger" },
  expirado: { label: "Expirado", tone: "neutral" },
  estornado: { label: "Estornado", tone: "danger" },
  a_estornar: { label: "Pago · a estornar", tone: "warning" },
  nao_pago: { label: "Não pago", tone: "neutral" },
};

export type StepState = "done" | "current" | "skipped" | "todo" | "stopped";
export type Step = { id: StationId; label: string; at: string | null; by: string | null; state: StepState };

export type Flow = {
  fulfillment: Fulfillment;
  /** Estação em que o pedido está parado (null = exceção). */
  station: StationId | null;
  /** Até onde chegou antes de virar exceção (ou a estação atual). */
  reached: StationId;
  exception: ExceptionId | null;
  /** Quando entrou na estação atual. */
  enteredAt: string;
  /** Horas paradas na estação atual. */
  ageH: number;
  late: boolean;
  payment: PaymentState;
  steps: Step[];
  /** Próxima etapa que o OS pode marcar (null = nenhuma; a retirada no evento é no balcão). */
  next: { action: Exclude<StageAction, "back">; label: string } | null;
  /** Pode voltar uma etapa (processamento, separação, pronto; entregue por envio). */
  canUndo: boolean;
};

type FlowInput = Pick<LOrder, "status" | "createdAt" | "paidAt" | "pickedUpAt" | "pickedUpBy" | "canceledAt" | "refundedAt" | "events"> &
  Partial<Pick<LOrder, "processingAt" | "processingBy" | "packedAt" | "packedBy" | "shippedAt" | "shippedBy" | "shippingMethod" | "paymentProvider">>;

export const fulfillmentOf = (o: { shippingMethod?: string | null }): Fulfillment => (!o.shippingMethod || o.shippingMethod === "retirada" ? "pickup" : "shipping");

/** Índice da maior etapa concluída: 0 recebido, 1 pago, 2 processamento, 3 separado, 4 pronto/enviado, 5 retirado. */
function reachedIndex(o: FlowInput) {
  if (o.status === "delivered" || (o.status === "refunded" && o.pickedUpAt)) return 5;
  if (o.shippedAt || o.status === "shipped") return 4;
  if (o.packedAt) return 3;
  if (o.processingAt) return 2;
  if (o.paidAt) return 1;
  return 0;
}

function exceptionOf(o: FlowInput): ExceptionId | null {
  if (o.status === "refunded") return "estornado";
  if (o.status !== "canceled") return null;
  if (o.paidAt) return "cancelado";
  // Último motivo do fim: prazo vencido ou cancelamento. A loja cancela sozinha ("Loja") quando o cartão é recusado.
  const last = [...(o.events ?? [])].reverse().find((e) => e.kind === "expired" || e.kind === "canceled");
  if (!last || last.kind === "expired") return "expirado";
  if (last.actor === "Loja" || /cart[ãa]o|recusad|cobrar/i.test(last.note ?? "")) return "recusado";
  return "cancelado";
}

function paymentOf(o: FlowInput, ex: ExceptionId | null): PaymentState {
  if (ex === "estornado") return "estornado";
  if (ex === "recusado") return "recusado";
  if (ex === "expirado") return "expirado";
  if (ex === "cancelado") return o.paidAt ? "a_estornar" : "nao_pago";
  return o.paidAt ? "aprovado" : "aguardando";
}

export function flowOf(o: FlowInput, now = Date.now()): Flow {
  const fulfillment = fulfillmentOf(o);
  const st = stations(fulfillment);
  const exception = exceptionOf(o);
  const r = reachedIndex(o);
  const stamps: [string | null, string | null][] = [
    [o.createdAt, null],
    [o.paidAt, o.paidAt ? paidBy(o) : null],
    [o.processingAt ?? null, o.processingBy ?? null],
    [o.packedAt ?? null, o.packedBy ?? null],
    [o.shippedAt ?? null, o.shippedBy ?? null],
    [r === 5 ? o.pickedUpAt : null, r === 5 ? o.pickedUpBy : null],
  ];
  const steps: Step[] = st.map((s, i) => {
    const [at, by] = stamps[i];
    let state: StepState;
    if (i < r) state = at ? "done" : "skipped";
    else if (i === r) state = exception ? "stopped" : "current";
    else state = "todo";
    // Pagamento: o "atual" de um pendente é a própria estação Recebido (aguardando pagamento).
    return { id: s.id, label: i === 1 && !o.paidAt ? "Pagamento" : s.state, at: i <= r ? at : null, by: i <= r ? by : null, state };
  });
  const enteredAt = (exception ? (o.status === "refunded" ? o.refundedAt : o.canceledAt) : null) ?? latest(stamps.slice(0, r + 1).map((x) => x[0])) ?? o.createdAt;
  const ageH = Math.max(0, (now - new Date(enteredAt).getTime()) / 3_600_000);
  const station = exception ? null : STATION_ORDER[r];
  const limit = station ? st[r].limitH : null;
  const NEXT: (Flow["next"])[] = [
    null,
    { action: "processing", label: "Iniciar processamento" },
    { action: "packed", label: "Marcar como separado" },
    { action: "shipped", label: fulfillment === "shipping" ? "Marcar como enviado" : "Marcar como pronto para retirada" },
    fulfillment === "shipping" ? { action: "delivered", label: "Marcar como entregue" } : null,
    null,
  ];
  return {
    fulfillment, station, reached: STATION_ORDER[r], exception, enteredAt, ageH,
    late: limit != null && ageH > limit,
    payment: paymentOf(o, exception),
    steps,
    next: exception ? null : NEXT[r],
    canUndo: !exception && (r >= 2 && r <= 4 || (r === 5 && fulfillment === "shipping")),
  };
}

function paidBy(o: FlowInput) {
  const e = [...(o.events ?? [])].reverse().find((x) => x.kind === "paid");
  return e?.actor ?? (o.paymentProvider === "pagarme" ? "Pagar.me" : null);
}
function latest(xs: (string | null)[]) {
  return xs.filter((x): x is string => !!x).sort().pop() ?? null;
}

export const stationIndex = (id: StationId) => STATION_ORDER.indexOf(id);

/** Filtro da URL (?e=): estação, exceção ou "atrasados". */
export function matchesStage(f: Flow, e: string | undefined, lateOnly?: boolean) {
  if (lateOnly && !f.late) return false;
  if (!e) return true;
  return f.station === e || f.exception === e;
}

// ---------- Linha do topo (WIP por estação) ----------
export type StationStat = Station & { count: number; cents: number; avgH: number | null; late: number; maxH: number };
export type LineStats = { fulfillment: Fulfillment | "mixed"; stations: StationStat[]; exceptions: { id: ExceptionId; label: string; hint: string; count: number; cents: number }[]; total: number };

export function lineStats(orders: (FlowInput & Pick<LOrder, "totalCents">)[], flows?: Flow[], now = Date.now()): LineStats {
  const fl = flows ?? orders.map((o) => flowOf(o, now));
  const kinds = new Set(fl.map((f) => f.fulfillment));
  const fulfillment: LineStats["fulfillment"] = kinds.size > 1 ? "mixed" : kinds.has("shipping") ? "shipping" : "pickup";
  const st = stations(fulfillment).map((s) => ({ ...s, count: 0, cents: 0, avgH: null as number | null, late: 0, maxH: 0, sumH: 0 }));
  const ex = EXCEPTIONS.map((e) => ({ ...e, count: 0, cents: 0 }));
  fl.forEach((f, i) => {
    const cents = orders[i].totalCents;
    if (f.exception) {
      const x = ex.find((e) => e.id === f.exception)!;
      x.count++;
      x.cents += cents;
      return;
    }
    const s = st[stationIndex(f.station!)];
    s.count++;
    s.cents += cents;
    // Na última estação, o tempo é o ciclo inteiro (do pedido até a retirada).
    const h = f.station === "retirado" ? Math.max(0, (new Date(f.enteredAt).getTime() - new Date(orders[i].createdAt).getTime()) / 3_600_000) : f.ageH;
    s.sumH += h;
    s.maxH = Math.max(s.maxH, h);
    if (f.late) s.late++;
  });
  return {
    fulfillment,
    stations: st.map(({ sumH, ...s }) => ({ ...s, avgH: s.count ? sumH / s.count : null })),
    exceptions: ex,
    total: fl.length,
  };
}

/** 3 min · 5 h · 2 d */
export function dur(h: number | null | undefined) {
  if (h == null) return "—";
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `${Math.round(h)} h`;
  return `${Math.round(h / 24)} d`;
}

// ---------- Transições (modo local; o banco faz o mesmo em loja.set_order_stage) ----------
export type StageFields = {
  status: LOrder["status"]; paidAt: string | null; shippingMethod?: string | null;
  processingAt?: string | null; processingBy?: string | null; packedAt?: string | null; packedBy?: string | null;
  shippedAt?: string | null; shippedBy?: string | null; pickedUpAt?: string | null; pickedUpBy?: string | null;
};
export type StageEventKind = "processing" | "packed" | "ready" | "shipped" | "delivered" | "stage_undone" | "pickup_undone";

/** Aplica a transição no objeto (muta) e devolve o evento do histórico. Lança os mesmos erros do banco. */
export function applyStage(o: StageFields, action: StageAction, actor: string, note: string | null, at = new Date().toISOString()): { kind: StageEventKind; result: string } {
  if (o.status === "canceled" || o.status === "refunded") throw new Error(`etapa_bloqueada:${o.status}`);
  if (o.status === "pending" || !o.paidAt) throw new Error("etapa_sem_pagamento");
  const ship = fulfillmentOf(o) === "shipping";
  const cur = o.status === "delivered" ? 4 : o.shippedAt || o.status === "shipped" ? 3 : o.packedAt ? 2 : o.processingAt ? 1 : 0;
  const names = ["paid", "processing", "packed", "shipped", "delivered"] as const;
  if (action === "back") {
    if (!note || note.trim().length < 3) throw new Error("invalido: nota");
    if (cur === 0) throw new Error("etapa_inicial");
    let kind: StageEventKind = "stage_undone";
    if (cur === 4) {
      o.status = "paid";
      o.pickedUpAt = null;
      o.pickedUpBy = null;
      if (!ship) kind = "pickup_undone";
    } else {
      if (cur === 1) { o.processingAt = null; o.processingBy = null; }
      if (cur === 2) { o.packedAt = null; o.packedBy = null; }
      if (cur === 3) { o.shippedAt = null; o.shippedBy = null; }
      if (o.status === "shipped") o.status = "paid";
    }
    return { kind, result: o.shippedAt ? "shipped" : o.packedAt ? "packed" : o.processingAt ? "processing" : "paid" };
  }
  const tgt = names.indexOf(action as (typeof names)[number]);
  if (tgt < 1) throw new Error("invalido: etapa");
  if (tgt <= cur) throw new Error(`etapa_ja_feita:${names[cur]}`);
  if (tgt === 4 && !ship) throw new Error("etapa_use_balcao");
  if (tgt === 1) { o.processingAt = at; o.processingBy = actor; }
  if (tgt === 2) { o.packedAt = at; o.packedBy = actor; }
  if (tgt === 3) { o.shippedAt = at; o.shippedBy = actor; }
  if (tgt === 4) { o.status = "delivered"; o.pickedUpAt = at; o.pickedUpBy = actor; }
  const kind: StageEventKind = tgt === 1 ? "processing" : tgt === 2 ? "packed" : tgt === 3 ? (ship ? "shipped" : "ready") : "delivered";
  return { kind, result: names[tgt] };
}

/** Rótulo das ações em massa. */
export const BULK_ACTIONS: { action: Exclude<StageAction, "back" | "delivered">; label: string; short: string; done: string }[] = [
  { action: "processing", label: "Iniciar processamento", short: "Processar", done: "em processamento" },
  { action: "packed", label: "Marcar como separados", short: "Separados", done: "separados" },
  { action: "shipped", label: "Marcar como prontos / enviados", short: "Prontos", done: "prontos / enviados" },
];

/** Para qual estação cada ação leva o pedido (o "soltar aqui" da linha). */
export const ACTION_TARGET: Record<Exclude<StageAction, "back">, StationId> = { processing: "processamento", packed: "separacao", shipped: "pronto", delivered: "retirado" };

/** Ação de "Avançar todos" de cada estação (só as que a ação em massa aceita). */
export const BULK_BY_STATION: Partial<Record<StationId, (typeof BULK_ACTIONS)[number]["action"]>> = { pagamento: "processing", processamento: "packed", separacao: "shipped" };

/** Classe da cor da etapa (tokens --st-* em app/globals.css). Exceção = vermelho. */
export const stTone = (id: string | null | undefined) => (id && (STATION_ORDER as string[]).includes(id) ? `st-${id}` : "st-ex");
