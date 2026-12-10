// Linha de processo dos pedidos, como numa linha de produção: estações ligadas, com o que está parado em cada uma.
// Este arquivo roda no servidor: monta os links (?e=…, &atraso=1) e os cartões de cada estação e entrega para
// o ProcessBoard (navegador), que cuida das cores por etapa, do clique, do teclado, do arrastar e do "ao vivo".
import { STATION_ORDER, type Flow, type LineStats, type StationId } from "@/lib/loja/etapas";
import { ProcessBoard, type BoardCard, type BoardLinks, type BoardStation } from "./ProcessBoard";

/** Até quantos cartões cada estação mostra na gaveta (o resto fica no "+N na lista"). */
const CARDS = 30;
/** Máximo do "Avançar todos" (o mesmo limite de advanceOrders). */
const BULK_MAX = 300;

type OrderLite = { id: string; code: string; name: string; totalCents: number };

type Props = {
  stats: LineStats;
  active?: string;
  lateOnly?: boolean;
  /** Link de cada estação/exceção (já com os outros filtros da página). */
  href: (e: string | null, late?: boolean) => string;
  compact?: boolean;
  /** Pedidos (na mesma ordem de flows) para os cartões da gaveta. Sem eles, a linha só filtra. */
  orders?: OrderLite[];
  flows?: Flow[];
  /** Link que abre a ficha do pedido. */
  orderHref?: (id: string) => string;
  manage?: boolean;
  /** Começa recolhida (cookie bos_loja_linha, lido pela página). */
  collapsed?: boolean;
};

export function ProcessLine({ stats, active, lateOnly, href, compact, orders, flows, orderHref, manage = false, collapsed = false }: Props) {
  // Links: clicar na estação ativa limpa; clicar no "atrasados" ativo volta para a estação inteira.
  const links: BoardLinks = { clear: href(null), sel: {}, late: {} };
  for (const x of [...stats.stations, ...stats.exceptions]) {
    const on = active === x.id;
    links.sel[x.id] = href(on ? null : x.id);
    links.late[x.id] = on && lateOnly ? href(x.id) : href(x.id, true);
  }

  // Cartões por estação: o mais antigo parado primeiro (fila da estação).
  const by = new Map<StationId, { card: BoardCard; at: string }[]>(STATION_ORDER.map((id) => [id, []]));
  const interactive = !!orders && !compact;
  if (interactive) {
    orders!.forEach((o, i) => {
      const f = flows?.[i];
      if (!f?.station) return;
      by.get(f.station)!.push({
        at: f.enteredAt,
        card: { id: o.id, code: o.code, name: o.name, cents: o.totalCents, ageH: f.ageH, late: f.late, next: f.next?.action ?? null, href: orderHref ? orderHref(o.id) : `?id=${o.id}` },
      });
    });
  }
  const stations: BoardStation[] = stats.stations.map((s) => {
    const all = (by.get(s.id) ?? []).sort((a, b) => a.at.localeCompare(b.at)).map((x) => x.card);
    // Na última estação (concluídos), os mais recentes primeiro.
    if (s.id === "retirado") all.reverse();
    return { ...s, cards: all.slice(0, CARDS), more: Math.max(0, all.length - CARDS), bulkIds: all.filter((c) => c.next).slice(0, BULK_MAX).map((c) => c.id) };
  });

  return (
    <ProcessBoard
      stations={stations}
      exceptions={stats.exceptions}
      active={active}
      lateOnly={lateOnly}
      links={links}
      manage={manage}
      interactive={interactive}
      compact={compact}
      at={new Date().toISOString()}
      startCollapsed={collapsed}
    />
  );
}
