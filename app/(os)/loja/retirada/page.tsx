import { requirePerm } from "@/lib/auth";
import { snapshot } from "@/lib/loja/store";
import { LojaError, ModeChip } from "../parts";
import { Balcao } from "./Balcao";

export const metadata = { title: "Loja · Retirada" };

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

export default async function Retirada() {
  await requirePerm("loja.pickup");
  let snap;
  try {
    snap = await snapshot();
  } catch (e) {
    return <LojaError error={e} />;
  }
  const t = today();
  const sold = snap.orders.filter((o) => o.status === "paid" || o.status === "delivered");
  const stats = {
    toPickup: snap.orders.filter((o) => o.status === "paid").length,
    today: snap.orders.filter((o) => o.pickedUpAt && new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(o.pickedUpAt)) === t).length,
    pickedUp: snap.orders.filter((o) => o.status === "delivered").length,
    sold: sold.length,
    pieces: snap.orders.filter((o) => o.status === "paid").reduce((n, o) => n + o.items.reduce((m, i) => m + i.quantity, 0), 0),
  };
  return (
    <div className="mx-auto w-full max-w-3xl p-4 md:p-6">
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <p className="eyebrow max-md:hidden">Loja · Retirada no evento</p>
          <h1 className="mt-1 text-[20px] font-semibold tracking-tight">Balcão de retirada</h1>
          <p className="mt-1 text-fg-2">Leia o QR do passe ou busque pelo ID, nome ou CPF. Confira o documento com foto antes de entregar.</p>
        </div>
        <ModeChip mode={snap.mode} />
      </div>
      <Balcao stats={stats} />
    </div>
  );
}
