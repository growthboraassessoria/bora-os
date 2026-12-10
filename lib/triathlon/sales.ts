// Leitura do WhatsApp do time de vendas (configuração "links" do site, no Projetos Bora). Só no servidor.
import "server-only";
import * as projetos from "@/lib/projetos/store";
import { linksSchema } from "@/lib/projetos/configs/bora-triathlon";

const SITE_SLUG = "bora-triathlon-70-3-brasilia";

export async function salesWhatsapp(): Promise<{ url: string; groupUrl: string; groupMode: "off" | "popup" | "redirect"; buy: { url: string; plan: string; total: number; installments: number; popup: boolean }; version: number; updatedAt: string | null; updatedBy: string | null }> {
  const snap = await projetos.snapshot();
  const p = snap.projects.find((x) => x.slug === SITE_SLUG);
  const c = p ? snap.configs.find((x) => x.projectId === p.id && x.key === "links") : null;
  const v = c ? linksSchema.safeParse(c.value) : null;
  return { url: v?.success ? v.data.teamWhatsapp : "", groupUrl: v?.success ? v.data.groupUrl : "", groupMode: v?.success ? v.data.groupMode : "off", buy: v?.success ? { url: v.data.buyUrl, plan: v.data.buyPlan, total: v.data.buyTotal, installments: v.data.buyInstallments, popup: v.data.buyPopup } : { url: "", plan: "", total: 0, installments: 1, popup: true }, version: c?.version ?? 0, updatedAt: c?.updatedAt ?? null, updatedBy: c?.updatedBy ?? null };
}

