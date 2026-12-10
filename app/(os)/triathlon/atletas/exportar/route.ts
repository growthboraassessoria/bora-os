// Exporta os candidatos do Triathlon em CSV (abre no Excel/Sheets). Sem a permissão de dados pessoais, contato sai mascarado.
import { requirePerm } from "@/lib/auth";
import { snapshot } from "@/lib/triathlon/store";
import { maskEmail, maskPhone } from "@/lib/triathlon/metrics";
import { ANSWER_LABEL, CHANNEL_LABEL, PIPELINE, PROFILE_LABEL, STAGE_LABEL } from "@/lib/triathlon/types";

const cell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  // Evita fórmula no Excel (=, +, -, @) e escapa aspas
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};
const br = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "");

export async function GET() {
  const a = await requirePerm("tri.leads.read");
  const pii = a.perms.has("tri.leads.pii");
  const snap = await snapshot();
  const head = ["Nome", "E-mail", "WhatsApp", "Cidade", "UF", "Perfil", "Situação", "Motivo da perda", "Etapa", "Responsável", "Próximo passo", "Quando", "Último contato", "Contatos registrados", "Senha criada", "Último acesso à área", "Canal", "Cupom", "Inscrição na prova", "Experiência", "Como treina", "Objetivo", "Período para contato", "Entrou em"];
  const lines = [...snap.athletes]
    .sort((x, y) => y.createdAt.localeCompare(x.createdAt))
    .map((x) =>
      [
        x.name, pii ? x.email : maskEmail(x.email), pii ? x.phone : maskPhone(x.phone), x.city ?? x.answers.city ?? "", x.answers.state ?? "",
        x.profile ? `${x.profile} · ${PROFILE_LABEL[x.profile]}` : "", PIPELINE.find((p) => p.id === x.commercialStatus)?.label ?? x.commercialStatus, x.lostReason ?? "",
        STAGE_LABEL[x.stage] ?? x.stage, x.ownerName ?? "", x.nextAction ?? "", br(x.nextActionAt), br(x.lastTouchAt), x.notesCount, x.hasPassword ? "Sim" : "Não", br(x.lastLoginAt),
        CHANNEL_LABEL[x.channel] ?? x.channel, x.coupon ?? "",
        ANSWER_LABEL.registration[x.answers.registration] ?? "", ANSWER_LABEL.level[x.answers.level] ?? "", ANSWER_LABEL.training[x.answers.training] ?? "", ANSWER_LABEL.goal[x.answers.goal] ?? "",
        x.answers.contactPeriod ?? "", br(x.createdAt),
      ].map(cell).join(";"),
    );
  try {
    await a.db.schema("os").rpc("log_event", { p_action: "tri.leads.export", p_entity: "tri.leads", p_entity_id: null, p_meta: { rows: lines.length, pii } });
  } catch {
    /* auditoria fora do ar não bloqueia */
  }
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  // BOM + ";" para o Excel em português abrir com acentos e colunas certas
  return new Response("﻿" + [head.map(cell).join(";"), ...lines].join("\r\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="candidatos-triathlon-${day}.csv"`, "cache-control": "no-store" },
  });
}
