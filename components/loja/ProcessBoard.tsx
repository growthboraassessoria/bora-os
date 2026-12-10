"use client";
// Linha de processo interativa dos pedidos (parte do navegador). Os dados chegam prontos de ProcessLine.tsx.
// - Cada estação tem a sua cor (tokens --st-* em app/globals.css); exceção em vermelho; atraso em âmbar com ponto pulsando.
// - Clicar numa estação filtra a lista (?e=); clicar de novo limpa. Teclado: ← → Home End andam, Enter/Espaço filtram,
//   ↓ abre os pedidos parados na estação, Esc fecha.
// - "Ver pedidos" abre os cartões da estação; arrastar um cartão para a próxima estação avança a etapa
//   (com confirmação e desfazer). No celular, no lugar de arrastar, o botão "Avançar".
// - "Avançar todos" usa a ação em massa. As regras do servidor continuam valendo; o erro aparece embaixo.
// - Atualiza sozinha a cada 20 s (pausa com a aba escondida ou no meio de uma ação) e depois de cada ação.
// - "Recolher" esconde estações e exceções e deixa só uma linha de resumo (dá mais tela para a lista).
//   A escolha fica num cookie (bos_loja_linha), lido pela página para já abrir do jeito certo.
import { useCallback, useEffect, useId, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ChevronDown, GripVertical, X } from "lucide-react";
import { Button, cx } from "@/components/ui";
import { num, time } from "@/lib/format";
import { brl } from "@/lib/loja/types";
import { ACTION_TARGET, BULK_BY_STATION, dur, stTone, type LineStats, type StageAction, type StationId, type StationStat } from "@/lib/loja/etapas";
import { advanceOrder, advanceOrders, undoStage } from "@/app/(os)/loja/pedidos/etapas-actions";

type Next = Exclude<StageAction, "back">;
export type BoardCard = { id: string; code: string; name: string; cents: number; ageH: number; late: boolean; next: Next | null; href: string };
export type BoardStation = StationStat & { cards: BoardCard[]; more: number; bulkIds: string[] };
export type BoardLinks = { clear: string; sel: Record<string, string>; late: Record<string, string> };
export type BoardProps = {
  stations: BoardStation[];
  exceptions: LineStats["exceptions"];
  active?: string;
  lateOnly?: boolean;
  links: BoardLinks;
  /** Pode mexer nas etapas (loja.orders.manage). */
  manage: boolean;
  /** Abre cartões, arrastar e atualização ao vivo (na página de pedidos). */
  interactive: boolean;
  compact?: boolean;
  /** Quando o servidor montou estes dados (para o "atualizado às"). */
  at: string;
  /** Começa recolhida (escolha guardada no cookie bos_loja_linha). */
  startCollapsed?: boolean;
};

const REFRESH_MS = 20_000;
const COLLAPSE_COOKIE = "bos_loja_linha";
const UNDO_NOTE = "Desfeito na linha de processo";
const BULK_DONE: Record<string, string> = { processing: "em processamento", packed: "separados", shipped: "prontos / enviados" };

type Note = { ok: boolean; text: string; undo?: { id: string; code: string } };
type Ask = { card: BoardCard; from: StationId; to: StationId };

export function ProcessBoard({ stations, exceptions, active, lateOnly, links, manage, interactive, compact, at, startCollapsed = false }: BoardProps) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const bodyId = useId();
  // Só a versão completa (página de pedidos) recolhe; a compacta do painel fica sempre aberta.
  const [collapsed, setCollapsed] = useState(!compact && startCollapsed);
  const [open, setOpen] = useState<StationId | null>(null);
  const [focusIdx, setFocusIdx] = useState(() => Math.max(0, stations.findIndex((s) => s.id === active)));
  const [tip, setTip] = useState<{ i: number; r: DOMRect } | null>(null);
  const [drag, setDrag] = useState<{ card: BoardCard; from: StationId } | null>(null);
  const [over, setOver] = useState<StationId | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [bulkAsk, setBulkAsk] = useState<StationId | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const [canDrag, setCanDrag] = useState(false);
  const [hover, setHover] = useState(false);
  const linkRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const drawerRef = useRef<HTMLDivElement>(null);
  const focusCards = useRef(false);
  // Tooltip com um atraso curto (não pisca ao passar o mouse de passagem).
  const tipTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showTip = (i: number, el: Element) => {
    if (tipTimer.current) clearTimeout(tipTimer.current);
    tipTimer.current = setTimeout(() => setTip({ i, r: el.getBoundingClientRect() }), 350);
  };
  const hideTip = () => {
    if (tipTimer.current) clearTimeout(tipTimer.current);
    setTip(null);
  };
  useEffect(() => () => { if (tipTimer.current) clearTimeout(tipTimer.current); }, []);

  const max = Math.max(1, ...stations.filter((s) => s.id !== "retirado").map((s) => s.count));
  const inLine = stations.reduce((n, s) => n + (s.id === "retirado" ? 0 : s.count), 0);
  const exTotal = exceptions.reduce((n, e) => n + e.count, 0);
  const label = (id: StationId) => stations.find((s) => s.id === id)?.label ?? id;
  const openSt = stations.find((s) => s.id === open) ?? null;

  // Arrastar só com mouse/trackpad; tooltip só onde existe "passar o mouse".
  useEffect(() => {
    const fine = matchMedia("(pointer: fine)");
    const hv = matchMedia("(hover: hover)");
    const upd = () => { setCanDrag(fine.matches); setHover(hv.matches); };
    upd();
    fine.addEventListener("change", upd);
    hv.addEventListener("change", upd);
    return () => { fine.removeEventListener("change", upd); hv.removeEventListener("change", upd); };
  }, []);

  // Ao vivo: refresh periódico, pausado com a aba escondida ou no meio de uma ação.
  const hold = useRef(false);
  useEffect(() => { hold.current = busy || !!ask || !!drag || !!bulkAsk; }, [busy, ask, drag, bulkAsk]);
  useEffect(() => {
    if (!interactive) return;
    const tick = () => { if (document.visibilityState === "visible" && !hold.current) router.refresh(); };
    const t = setInterval(tick, REFRESH_MS);
    const vis = () => { if (document.visibilityState === "visible") tick(); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vis); };
  }, [interactive, router]);

  // Aviso de sucesso some sozinho depois de 10 s (o desfazer vale nesse tempo).
  useEffect(() => {
    if (!note?.ok) return;
    const t = setTimeout(() => setNote(null), 10_000);
    return () => clearTimeout(t);
  }, [note]);

  // ↓ na estação abre a gaveta e leva o foco para o primeiro cartão.
  useEffect(() => {
    if (!open || !focusCards.current) return;
    focusCards.current = false;
    drawerRef.current?.querySelector<HTMLElement>("[data-card-link]")?.focus();
  }, [open]);

  const toggle = useCallback((id: StationId) => { setOpen((o) => (o === id ? null : id)); setBulkAsk(null); }, []);

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    if (next) { setOpen(null); setBulkAsk(null); hideTip(); }
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${COLLAPSE_COOKIE}=${next ? "collapsed" : "open"}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  };

  const onKey = (i: number) => (e: React.KeyboardEvent<HTMLAnchorElement>) => {
    const n = stations.length;
    let j: number | null = null;
    if (e.key === "ArrowRight") j = (i + 1) % n;
    else if (e.key === "ArrowLeft") j = (i - 1 + n) % n;
    else if (e.key === "Home") j = 0;
    else if (e.key === "End") j = n - 1;
    else if (e.key === " ") { e.preventDefault(); e.currentTarget.click(); return; }
    else if (e.key === "ArrowDown" && interactive) { e.preventDefault(); focusCards.current = true; setOpen(stations[i].id); hideTip(); return; }
    else if (e.key === "Escape") { setOpen(null); hideTip(); return; }
    if (j == null) return;
    e.preventDefault();
    setFocusIdx(j);
    hideTip();
    const el = linkRefs.current[j];
    el?.focus();
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  // ---------- Ações ----------
  const targetOf = (c: BoardCard) => (c.next ? ACTION_TARGET[c.next] : null);
  const canDropOn = (id: StationId) => !!drag && targetOf(drag.card) === id;

  const confirmAdvance = () => {
    const a = ask;
    if (!a || !a.card.next) return;
    start(async () => {
      setAsk(null);
      setNote(null);
      const r = await advanceOrder(a.card.id, a.card.next!);
      if (!r.ok) return setNote({ ok: false, text: `${a.card.code}: ${r.error}` });
      setNote({ ok: true, text: `${a.card.code} foi para ${label(a.to)}.`, undo: { id: a.card.id, code: a.card.code } });
      router.refresh();
    });
  };

  const undo = () => {
    const u = note?.undo;
    if (!u) return;
    start(async () => {
      setNote(null);
      const r = await undoStage(u.id, UNDO_NOTE);
      setNote(r.ok ? { ok: true, text: `${u.code} voltou uma etapa.` } : { ok: false, text: `${u.code}: ${r.error}` });
      router.refresh();
    });
  };

  const runBulk = (s: BoardStation) => {
    const action = BULK_BY_STATION[s.id];
    if (!action || !s.bulkIds.length) return;
    start(async () => {
      setBulkAsk(null);
      setNote(null);
      const r = await advanceOrders(s.bulkIds, action);
      if (!r.ok) return setNote({ ok: false, text: r.error });
      const { done, skipped } = r.data!;
      const left = skipped.length ? ` ${skipped.length} ficaram de fora: ${skipped.slice(0, 3).map((x) => `${x.code} (${x.error.replace(/\.$/, "")})`).join(", ")}${skipped.length > 3 ? "…" : ""}.` : "";
      setNote({ ok: !skipped.length, text: `${done} ${done === 1 ? "pedido" : "pedidos"} ${BULK_DONE[action]}.${left}` });
      router.refresh();
    });
  };

  return (
    <section aria-label="Linha de processo dos pedidos" className="min-w-0">
      {!compact && (
        // Computador: título · resumo (recolhida) · ao vivo e Recolher, numa linha só.
        // Celular: título e Recolher em cima; o resumo (recolhida) desce para uma faixa própria que rola de lado.
        <div className={cx("flex flex-wrap items-center gap-x-3 gap-y-1.5", !collapsed && "mb-2")}>
          <button type="button" onClick={toggleCollapsed} aria-expanded={!collapsed} aria-controls={bodyId}
            title={collapsed ? "Mostrar a linha de processo" : "Recolher a linha de processo (mais espaço para a lista)"}
            className="eyebrow order-1 -mx-1 flex shrink-0 items-center gap-1 rounded-xs px-1 py-0.5 hover:bg-surface-2 hover:text-fg-2">
            <ChevronDown size={12} aria-hidden className={cx("transition-transform duration-150", collapsed && "-rotate-90")} />
            <span aria-live="polite">Linha de processo · <span className="text-fg">{num(inLine)}</span><span className="max-md:hidden"> em andamento</span></span>
          </button>
          {/* Recolhida: o que está parado em cada estação e as exceções (cada item ainda filtra). */}
          {collapsed && (
            <ul className="no-scrollbar order-3 flex min-w-0 basis-full items-center gap-1 overflow-x-auto md:order-2 md:flex-1 md:basis-0" aria-label="Resumo da linha de processo">
              {stations.filter((s) => s.count > 0 && s.id !== "retirado").map((s) => {
                const on = active === s.id;
                return (
                  <li key={s.id} className={cx(stTone(s.id), "shrink-0")}>
                    <Link href={links.sel[s.id]} scroll={false} aria-current={on ? "true" : undefined}
                      title={`${s.label}: ${num(s.count)} ${s.count === 1 ? "pedido" : "pedidos"}${s.late ? ` · ${num(s.late)} ${s.late === 1 ? "atrasado" : "atrasados"}` : ""}`}
                      className={cx("flex h-6 items-center gap-1.5 whitespace-nowrap rounded-xs border px-1.5 text-[11px]",
                        on ? "border-(--st)/60 bg-(--st)/12 text-fg" : "border-line text-fg-2 hover:bg-surface-2")}>
                      <span className="h-1.5 w-1.5 rounded-full bg-(--st)" aria-hidden />
                      {s.label}
                      <span className="num text-fg">{num(s.count)}</span>
                      {s.late > 0 && <span className="num flex items-center gap-1 text-warning"><span className="late-dot h-1.5 w-1.5 rounded-full" aria-hidden />{num(s.late)}</span>}
                    </Link>
                  </li>
                );
              })}
              {exceptions.filter((e) => e.count > 0).map((e) => {
                const on = active === e.id;
                return (
                  <li key={e.id} className="shrink-0">
                    <Link href={links.sel[e.id]} scroll={false} title={e.hint} aria-current={on ? "true" : undefined}
                      className={cx("flex h-6 items-center gap-1.5 whitespace-nowrap rounded-xs border px-1.5 text-[11px]",
                        on ? "border-danger/60 bg-danger-soft text-fg" : "border-line text-fg-2 hover:bg-surface-2")}>
                      <span className="h-1.5 w-1.5 rounded-full bg-danger" aria-hidden />
                      {e.label}
                      <span className="num text-danger">{num(e.count)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mono order-2 ml-auto flex shrink-0 items-center gap-3 text-[10.5px] text-fg-3 md:order-3">
            {active
              ? <Link href={links.clear} scroll={false} className="text-fg-2 underline-offset-2 hover:underline">limpar filtro ×</Link>
              : !collapsed && <span className="max-lg:hidden">clique filtra · ▾ mostra os pedidos{manage && interactive ? " · arraste para a próxima estação" : ""}</span>}
            {interactive && (
              <button type="button" onClick={() => router.refresh()} className="flex items-center gap-1.5 hover:text-fg-2 max-md:p-1" title="Atualiza sozinho a cada 20 s. Clique para atualizar agora." aria-label={`Ao vivo, atualizado às ${time(at)}. Atualizar agora`}>
                <span className={cx("h-1.5 w-1.5 rounded-full bg-fg-3", busy ? "animate-pulse" : "")} aria-hidden />
                <span className="max-md:hidden">ao vivo · {time(at)}</span>
              </button>
            )}
            <button type="button" onClick={toggleCollapsed} aria-expanded={!collapsed} aria-controls={bodyId}
              className="flex h-6 items-center gap-1 rounded-xs border border-line px-1.5 uppercase tracking-[0.08em] text-fg-2 hover:bg-surface-2 hover:text-fg">
              {collapsed ? "Mostrar" : "Recolher"}
              <ChevronDown size={12} aria-hidden className={cx("transition-transform duration-150", !collapsed && "rotate-180")} />
            </button>
          </p>
        </div>
      )}

      {/* Corpo da linha (estações, gaveta e exceções). Recolhida, some e devolve a altura para a lista. */}
      <div id={bodyId} hidden={collapsed}>
      {/* Estações. No celular rola para o lado dentro da própria faixa. */}
      <div className="no-scrollbar -mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
        <ol className="flex min-w-max md:min-w-0" aria-label="Estações">
          {stations.map((s, i) => {
            const on = active === s.id;
            const dim = !!active && !on && !drag;
            const last = i === stations.length - 1;
            const nx = stations[i + 1];
            const share = s.id === "retirado" ? 0 : s.count / max;
            const drop = canDropOn(s.id);
            const isOpen = open === s.id;
            return (
              <li key={s.id}
                className={cx(stTone(s.id), "relative min-w-[150px] flex-1 md:min-w-[136px]", compact && "min-w-[108px] md:min-w-[108px]")}
                onMouseEnter={(e) => { if (hover && !drag) showTip(i, e.currentTarget); }}
                onMouseLeave={hideTip}
                onMouseDown={hideTip}
                onDragOver={(e) => { if (!drop) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (over !== s.id) setOver(s.id); }}
                onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver((o) => (o === s.id ? null : o)); }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (drop && drag) setAsk({ card: drag.card, from: drag.from, to: s.id });
                  setDrag(null);
                  setOver(null);
                }}
                data-station={s.id}
              >
                {/* Trilho: nó numerado + esteira (da cor desta etapa para a da próxima) */}
                <div className="flex items-center" aria-hidden>
                  <span className={cx(
                    "mono grid h-5 min-w-5 shrink-0 place-items-center rounded-xs border px-1 text-[10px] transition-colors",
                    on ? "border-(--st) bg-(--st) text-bg" : s.count ? "border-(--st)/70 text-(--st)" : "border-line-strong text-fg-3",
                  )}>{String(i + 1).padStart(2, "0")}</span>
                  {!last && (
                    <span className="relative mx-1 flex h-[2px] flex-1 items-center">
                      <span className="flow-track h-full w-full rounded-full" data-on={s.count > 0 ? "1" : "0"} style={{ "--a": `var(--st-${s.id})`, "--b": `var(--st-${nx.id})` } as React.CSSProperties} />
                      <span className="absolute -right-0.5 -top-[3px] h-0 w-0 border-y-[4px] border-l-[5px] border-y-transparent" style={{ borderLeftColor: `var(--st-${nx.id})` }} />
                    </span>
                  )}
                </div>

                <div className={cx(
                  "@container relative mr-2 mt-2 rounded-sm border border-t-2 px-2.5 py-2 transition-[background-color,opacity,box-shadow] duration-150",
                  on ? "border-(--st)/70 border-t-(--st) bg-(--st)/12 shadow-[0_0_0_1px_color-mix(in_srgb,var(--st)_35%,transparent)]" : "border-line border-t-(--st)/70 bg-surface hover:bg-surface-2",
                  dim && "opacity-60 hover:opacity-100",
                  drop && "outline-2 outline-offset-2 outline-dashed outline-(--st)",
                  over === s.id && "bg-(--st)/20",
                  isOpen && !on && "bg-surface-2",
                )}>
                  <Link
                    ref={(el) => { linkRefs.current[i] = el; }}
                    href={links.sel[s.id]}
                    scroll={false}
                    tabIndex={i === focusIdx ? 0 : -1}
                    onFocus={(e) => { setFocusIdx(i); if (hover) showTip(i, e.currentTarget.closest("li")!); }}
                    onBlur={hideTip}
                    onKeyDown={onKey(i)}
                    className="absolute inset-0 z-0 rounded-sm"
                    aria-label={`${s.label}: ${s.count} ${s.count === 1 ? "pedido" : "pedidos"}${s.late ? `, ${s.late} atrasados` : ""}${on ? " (filtro ativo; clique de novo para limpar)" : ""}`}
                    aria-current={on ? "true" : undefined}
                    aria-describedby={tip?.i === i ? "pl-tip" : undefined}
                    aria-keyshortcuts={interactive ? "ArrowLeft ArrowRight ArrowDown" : "ArrowLeft ArrowRight"}
                  />
                  <div className="pointer-events-none relative flex items-start justify-between gap-1">
                    <p className="eyebrow truncate text-(--st)!">{s.label}</p>
                    {drop && <span className="mono shrink-0 text-[9.5px] uppercase tracking-[0.06em] text-(--st)">soltar aqui</span>}
                  </div>
                  <p className="num pointer-events-none relative mt-1 text-[22px] font-medium leading-none tracking-tight">{num(s.count)}</p>
                  {!compact && <p className="num pointer-events-none relative mt-1 truncate text-[11px] text-fg-2">{brl(s.cents)}</p>}
                  <p className="mono pointer-events-none relative mt-0.5 truncate text-[10.5px] text-fg-3">
                    {s.id === "retirado" ? "ciclo" : "média"} {dur(s.avgH)}
                  </p>
                  {!compact && <p className="pointer-events-none relative mt-0.5 truncate text-[11px] text-fg-3">{s.waits}</p>}
                  {/* Carga da estação (proporção do maior WIP da linha), na cor da etapa */}
                  {s.id !== "retirado" && (
                    <div className="pointer-events-none relative mt-2 h-1 w-full rounded-xs bg-surface-3">
                      <div className="h-full rounded-xs bg-(--st) transition-[width] duration-500" style={{ width: `${Math.round(share * 100)}%` }} />
                    </div>
                  )}
                  <div className="relative mt-1.5 flex min-h-[18px] items-center gap-1">
                    {s.late > 0 && (
                      <Link href={links.late[s.id]} scroll={false} title={`Parados há mais de ${dur(s.limitH)} nesta estação`} tabIndex={i === focusIdx ? 0 : -1}
                        className={cx("mono relative z-10 inline-flex h-[18px] min-w-0 items-center gap-1 overflow-hidden whitespace-nowrap rounded-xs px-1.5 text-[10px] uppercase tracking-[0.06em]", on && lateOnly ? "bg-warning text-bg" : "bg-warning-soft text-warning hover:brightness-110")}>
                        <span className={cx("h-1.5 w-1.5 shrink-0 rounded-full", on && lateOnly ? "bg-bg" : "late-dot")} aria-hidden />
                        {s.late} &gt; {dur(s.limitH)}
                      </Link>
                    )}
                    {interactive && s.count > 0 && (
                      <button type="button" onClick={() => toggle(s.id)} aria-expanded={isOpen} aria-controls="pl-drawer"
                        className={cx("mono relative z-10 ml-auto inline-flex h-7 min-w-7 shrink-0 items-center justify-center gap-0.5 rounded-xs px-1 text-[10px] uppercase tracking-[0.06em] md:h-[18px] md:min-w-0", isOpen ? "bg-(--st)/15 text-(--st)" : "text-fg-3 hover:bg-(--st)/10 hover:text-(--st)")}
                        title={isOpen ? "Fechar os pedidos desta estação" : "Ver os pedidos parados nesta estação"}>
                        <span className={cx("hidden", s.late > 0 ? "@[170px]:inline" : "@[100px]:inline")}>{isOpen ? "fechar" : "ver"}</span>
                        <ChevronDown size={12} className={cx("transition-transform", isOpen && "rotate-180")} />
                        <span className="sr-only">pedidos de {s.label}</span>
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Gaveta: pedidos parados na estação aberta */}
      {interactive && openSt && (
        <Drawer
          ref={drawerRef}
          st={openSt}
          nextLabel={(c) => { const t = targetOf(c); return t ? label(t) : null; }}
          targetOf={targetOf}
          manage={manage}
          canDrag={canDrag}
          busy={busy}
          dragging={drag?.card.id ?? null}
          selHref={links.sel[openSt.id]}
          activeHere={active === openSt.id}
          bulkAsk={bulkAsk === openSt.id}
          bulkLabel={BULK_BY_STATION[openSt.id] ? label(ACTION_TARGET[BULK_BY_STATION[openSt.id]!]) : null}
          onBulkAsk={(v) => setBulkAsk(v ? openSt.id : null)}
          onBulk={() => runBulk(openSt)}
          onClose={() => { setOpen(null); linkRefs.current[stations.indexOf(openSt)]?.focus(); }}
          onDragStart={(c) => { setDrag({ card: c, from: openSt.id }); hideTip(); }}
          onDragEnd={() => { setDrag(null); setOver(null); }}
          onAdvance={(c) => { const t = targetOf(c); if (t) setAsk({ card: c, from: openSt.id, to: t }); }}
        />
      )}

      {/* Exceções: saíram da linha (vermelho) */}
      <div className={cx("no-scrollbar -mx-4 mt-2 overflow-x-auto px-4 md:mx-0 md:px-0", compact && "mt-3")}>
        <ul className="flex min-w-max items-stretch gap-1 md:min-w-0 md:flex-wrap">
          <li className="mono flex items-center pr-1 text-[10px] uppercase tracking-[0.08em] text-fg-3">Exceções · {num(exTotal)}</li>
          {exceptions.map((e) => {
            const on = active === e.id;
            return (
              <li key={e.id}>
                <Link href={links.sel[e.id]} scroll={false} title={e.hint} aria-current={on ? "true" : undefined}
                  className={cx("flex h-7 items-center gap-1.5 whitespace-nowrap rounded-sm border px-2 text-[11.5px]",
                    on ? "border-danger/60 bg-danger-soft" : "border-line hover:bg-surface-2", e.count ? "text-fg" : "text-fg-3", !!active && !on && "opacity-60 hover:opacity-100")}>
                  <span className={cx("h-1.5 w-1.5 rounded-full", e.count ? "bg-danger" : "bg-line-strong")} />
                  {e.label}
                  <span className={cx("num", e.count ? "text-danger" : "text-fg-3")}>{num(e.count)}</span>
                  {!compact && e.count > 0 && <span className="num text-fg-3">· {brl(e.cents)}</span>}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>

      </div>

      {/* Resumo da estação ao passar o mouse (fixo na tela para não ser cortado pela faixa que rola) */}
      {tip && !drag && !collapsed && <Tip st={stations[tip.i]} next={stations[tip.i + 1]} r={tip.r} manage={manage && interactive} />}

      {/* Confirmação curta, desfazer e erros */}
      {(ask || note) && (
        <div className="fixed inset-x-4 bottom-4 z-40 mx-auto max-w-[460px] rounded-md border border-line-strong bg-surface p-3 shadow-(--shadow) fade-in" role={ask ? "alertdialog" : "status"} aria-label={ask ? "Confirmar avanço de etapa" : "Resultado"}>
          {ask ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className="min-w-0 flex-1 text-[12.5px] text-fg-2">
                Avançar <span className="mono text-fg">{ask.card.code}</span> de{" "}
                <span className={cx(stTone(ask.from), "text-(--st)")}>{label(ask.from)}</span> para{" "}
                <span className={cx(stTone(ask.to), "font-medium text-(--st)")}>{label(ask.to)}</span>?
              </p>
              <span className="flex gap-1.5">
                <Button variant="ghost" onClick={() => setAsk(null)} disabled={busy}>Cancelar</Button>
                <Button variant="primary" autoFocus onClick={confirmAdvance} disabled={busy} onKeyDown={(e) => { if (e.key === "Escape") setAsk(null); }}>{busy ? "Salvando…" : "Avançar"}</Button>
              </span>
            </div>
          ) : note && (
            <div className="flex items-center gap-2">
              <p className={cx("min-w-0 flex-1 text-[12.5px]", note.ok ? "text-fg-2" : "text-danger")}>{note.text}</p>
              {note.undo && <Button onClick={undo} disabled={busy}>{busy ? "Desfazendo…" : "Desfazer"}</Button>}
              <button type="button" onClick={() => setNote(null)} className="grid h-8 w-8 place-items-center rounded-sm text-fg-3 hover:bg-surface-2 hover:text-fg" aria-label="Fechar aviso"><X size={14} /></button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

// ---------- Resumo da estação (tooltip) ----------
function Tip({ st: s, next, r, manage }: { st: BoardStation; next?: BoardStation; r: DOMRect; manage: boolean }) {
  const W = 260;
  const left = Math.min(Math.max(8, r.left), window.innerWidth - W - 8);
  const bulk = BULK_BY_STATION[s.id];
  return (
    <div id="pl-tip" role="tooltip" className={cx(stTone(s.id), "pointer-events-none fixed z-40 rounded-md border border-line-strong bg-surface p-3 text-[12px] shadow-(--shadow) fade-in")} style={{ top: r.bottom + 6, left, width: W }}>
      <p className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-xs bg-(--st)" aria-hidden /><span className="font-medium text-(--st)">{s.label}</span><span className="text-fg-3">· {s.state.toLowerCase()}</span></p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
        <dt className="text-fg-3">Parados</dt><dd className="num text-right">{num(s.count)} · {brl(s.cents)}</dd>
        <dt className="text-fg-3">{s.id === "retirado" ? "Ciclo médio" : "Tempo médio"}</dt><dd className="num text-right">{dur(s.avgH)}</dd>
        {s.id !== "retirado" && s.count > 0 && <><dt className="text-fg-3">Mais antigo</dt><dd className="num text-right">{dur(s.maxH)}</dd></>}
        <dt className="text-fg-3">Limite</dt><dd className="num text-right">{s.limitH == null ? "sem limite" : dur(s.limitH)}</dd>
        {s.late > 0 && <><dt className="text-warning">Atrasados</dt><dd className="num text-right text-warning">{num(s.late)}</dd></>}
      </dl>
      <p className="mt-2 text-fg-3">Espera: {s.waits}{next ? <> → <span className={cx(stTone(next.id), "text-(--st)")}>{next.label}</span></> : ""}</p>
      {manage && (bulk || s.cards.some((c) => c.next)) && <p className="mt-1 text-[11px] text-fg-3">Abra (▾) e arraste um pedido para a próxima estação{bulk ? ", ou avance todos" : ""}.</p>}
    </div>
  );
}

// ---------- Gaveta com os cartões ----------
type DrawerProps = {
  st: BoardStation;
  nextLabel: (c: BoardCard) => string | null;
  targetOf: (c: BoardCard) => StationId | null;
  manage: boolean;
  canDrag: boolean;
  busy: boolean;
  dragging: string | null;
  selHref: string;
  activeHere: boolean;
  bulkAsk: boolean;
  bulkLabel: string | null;
  onBulkAsk: (v: boolean) => void;
  onBulk: () => void;
  onClose: () => void;
  onDragStart: (c: BoardCard) => void;
  onDragEnd: () => void;
  onAdvance: (c: BoardCard) => void;
  ref: React.Ref<HTMLDivElement>;
};

function Drawer({ st: s, nextLabel, targetOf, manage, canDrag, busy, dragging, selHref, activeHere, bulkAsk, bulkLabel, onBulkAsk, onBulk, onClose, onDragStart, onDragEnd, onAdvance, ref }: DrawerProps) {
  const n = s.bulkIds.length;
  return (
    <div ref={ref} id="pl-drawer" className={cx(stTone(s.id), "mt-2 rounded-sm border border-(--st)/40 border-l-2 border-l-(--st) bg-surface fade-in")} role="region" aria-label={`Pedidos parados em ${s.label}`}
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line px-3 py-2">
        <p className="min-w-0 text-[12px] text-fg-2 max-md:basis-full md:flex-1">
          <span className="font-medium text-(--st)">{s.label}</span> · {num(s.count)} {s.count === 1 ? "pedido parado" : "pedidos parados"}
          <span className="max-md:hidden"> · mais antigo primeiro</span>
          {manage && canDrag && s.cards.some((c) => c.next) && <span className="max-md:hidden text-fg-3"> · arraste para a próxima estação</span>}
        </p>
        <div className="flex flex-wrap items-center gap-1.5 max-md:w-full">
          {manage && bulkLabel && n > 0 && (bulkAsk ? (
            <span className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Confirmar avançar todos">
              <span className="text-[12px] text-fg-2">Avançar {n} para <span className="text-fg">{bulkLabel}</span>?</span>
              <Button variant="ghost" onClick={() => onBulkAsk(false)} disabled={busy}>Cancelar</Button>
              <Button variant="primary" autoFocus onClick={onBulk} disabled={busy}>{busy ? "Salvando…" : "Confirmar"}</Button>
            </span>
          ) : (
            <Button onClick={() => onBulkAsk(true)} disabled={busy} className="border-(--st)/50! hover:bg-(--st)/10!" title={`Avança os ${n} pedidos desta estação para ${bulkLabel}. Cada um segue as regras; os que não podem ficam de fora.`}>
              Avançar todos <span className="num text-fg-3">{n}</span> <ArrowRight size={13} /> <span className="max-md:hidden">{bulkLabel}</span>
            </Button>
          ))}
          {!activeHere && <Link href={selHref} scroll={false} className="mono px-1 text-[10.5px] uppercase tracking-[0.06em] text-fg-3 hover:text-fg max-md:ml-auto">filtrar lista</Link>}
          <button type="button" onClick={onClose} className="grid h-10 w-10 md:h-8 md:w-8 place-items-center rounded-sm text-fg-3 hover:bg-surface-2 hover:text-fg" aria-label="Fechar pedidos da estação"><X size={14} /></button>
        </div>
      </div>
      {s.cards.length ? (
        <ul className="grid max-h-[60vh] gap-1.5 overflow-y-auto p-2 sm:grid-cols-2 md:max-h-[264px] lg:grid-cols-3 2xl:grid-cols-4">
          {s.cards.map((c) => {
            const to = nextLabel(c);
            const drag = manage && canDrag && !!c.next;
            return (
              <li key={c.id}
                draggable={drag}
                onDragStart={(e) => { e.dataTransfer.setData("text/plain", c.id); e.dataTransfer.effectAllowed = "move"; onDragStart(c); }}
                onDragEnd={onDragEnd}
                data-card={c.code}
                className={cx("group relative flex min-w-0 items-stretch gap-1.5 rounded-sm border border-line bg-bg px-2 py-1.5 hover:border-(--st)/50",
                  drag && "cursor-grab active:cursor-grabbing", dragging === c.id && "opacity-40")}>
                {drag && <GripVertical size={13} className="mt-0.5 shrink-0 text-fg-3 group-hover:text-(--st)" aria-hidden />}
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <Link href={c.href} scroll={false} draggable={false} data-card-link className="mono truncate text-[12px] font-medium hover:underline">
                      {c.code}
                      <span className="absolute inset-0" aria-hidden />
                    </Link>
                    <span className="num shrink-0 text-[11.5px]">{brl(c.cents)}</span>
                  </div>
                  <p className="truncate text-[11.5px] text-fg-2">{c.name}</p>
                  <div className="mt-0.5 flex items-center justify-between gap-2">
                    <span className={cx("mono flex items-center gap-1 text-[10.5px]", c.late ? "text-warning" : "text-fg-3")} title={c.late ? "Acima do limite desta estação" : undefined}>
                      {c.late && <span className="late-dot h-1.5 w-1.5 shrink-0 rounded-full" aria-hidden />}
                      há {dur(c.ageH)}{c.late && <span className="sr-only"> (atrasado)</span>}
                    </span>
                    {manage && c.next && to && (
                      <button type="button" onClick={() => onAdvance(c)} disabled={busy}
                        className={cx(stTone(targetOf(c)), "relative z-10 inline-flex h-7 items-center gap-1 rounded-xs border border-(--st)/50 px-1.5 text-[11px] text-fg hover:bg-(--st)/12 md:h-[20px]",
                          canDrag && "md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100")}
                        aria-label={`Avançar ${c.code} para ${to}`}>
                        Avançar <ArrowRight size={11} className="text-(--st)" />
                        <span className="h-1.5 w-1.5 rounded-full bg-(--st)" aria-hidden />
                        <span className="max-w-[90px] truncate text-(--st) md:hidden">{to}</span>
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
          {s.more > 0 && (
            <li className="flex items-center justify-center rounded-sm border border-dashed border-line px-2 py-1.5 text-[11.5px] text-fg-3">
              <Link href={selHref} scroll={false} className="hover:text-fg">+{num(s.more)} na lista →</Link>
            </li>
          )}
        </ul>
      ) : (
        <p className="px-3 py-3 text-fg-3">Nenhum pedido parado aqui.</p>
      )}
      {s.id === "recebido" && s.cards.length > 0 && <p className="border-t border-line px-3 py-1.5 text-[11px] text-fg-3">A linha anda depois do pagamento aprovado.</p>}
      {s.id === "pronto" && s.cards.some((c) => !c.next) && <p className="border-t border-line px-3 py-1.5 text-[11px] text-fg-3">Retirada no evento se confirma no balcão, com documento.</p>}
    </div>
  );
}
