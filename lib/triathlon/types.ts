// Tipos do módulo Triathlon (BORA Triathlon 70.3 Brasília).
export type TAthlete = {
  leadId: string;
  athleteId: string;
  name: string;
  email: string;
  phone: string;
  boraIdMatch: string;
  stage: string;
  commercialStatus: string;
  profile: string | null;
  registeredWithoutCoach: boolean;
  beginner: boolean;
  experienced: boolean;
  needsBike: boolean;
  channel: string;
  viaCoach: boolean;
  coupon: string | null;
  utmSource: string | null;
  utmCampaign: string | null;
  revenue: number;
  createdAt: string;
  answers: Record<string, string>;
  completedAt: string | null;
  contactRequestedAt: string | null;
  contactReason: string | null;
  lastLoginAt: string | null;
  workouts: number;
  km: number;
  // Gestão de candidatos
  city: string | null;
  ownerId: string | null;
  ownerName: string | null;
  nextActionAt: string | null;
  nextAction: string | null;
  lostReason: string | null;
  lastTouchAt: string | null;
  lastNote: { kind: string; body: string; at: string; by: string | null } | null;
  notesCount: number;
  hasPassword: boolean;
};
export type TNote = { id: string; leadId: string; kind: string; body: string; authorName: string | null; at: string };
export const NOTE_KINDS: { id: string; label: string }[] = [
  { id: "whatsapp", label: "WhatsApp" },
  { id: "ligacao", label: "Ligação" },
  { id: "reuniao", label: "Reunião / avaliação" },
  { id: "email", label: "E-mail" },
  { id: "nota", label: "Anotação" },
];
export const NOTE_LABEL: Record<string, string> = { ...Object.fromEntries(NOTE_KINDS.map((k) => [k.id, k.label])), sistema: "Sistema" };
/** Colunas do funil de gestão (situação comercial), na ordem do trabalho. */
export const PIPELINE: { id: string; label: string; hint: string }[] = [
  { id: "new", label: "Novo", hint: "Ainda sem contato" },
  { id: "in_contact", label: "Em contato", hint: "Conversa iniciada" },
  { id: "proposal_sent", label: "Proposta enviada", hint: "Plano e condições enviados" },
  { id: "won", label: "Fechou", hint: "Virou aluno" },
  { id: "not_now", label: "Agora não", hint: "Retomar depois" },
  { id: "lost", label: "Perdido", hint: "Não segue" },
];
export const LOST_REASONS = ["Preço", "Sem tempo agora", "Já tem assessoria", "Não vai fazer a prova", "Sem resposta", "Outro"];
export type TWorkout = { athleteId: string; modality: string; date: string; km: number; min: number; source: string };
export type TBenefit = { id: string; title: string; partner: string; category: string; offerLabel: string; eligibility: string; active: boolean; stock: number | null; example: boolean; redeemed: number; remaining: number | null };
export type TRedemption = { id: string; benefitId: string; athleteId: string; status: string; createdAt: string };
export type TEvent = { name: string; sessionId: string | null; leadId: string | null; createdAt: string; props: Record<string, unknown> };
export type TSnapshot = { mode: "supabase" | "local"; athletes: TAthlete[]; benefits: TBenefit[]; redemptions: TRedemption[]; workouts: TWorkout[]; events: TEvent[]; members: number };

export const STAGES: { id: string; label: string }[] = [
  { id: "lead_registered", label: "Diagnóstico iniciado" },
  { id: "assessment_completed", label: "Diagnóstico concluído" },
  { id: "evaluation_requested", label: "Avaliação solicitada" },
  { id: "proposal_received", label: "Proposta enviada" },
  { id: "checkout_started", label: "Contratação iniciada" },
  { id: "payment_confirmed", label: "Pagamento confirmado" },
  { id: "active_student", label: "Aluno ativo" },
];
export const STAGE_LABEL: Record<string, string> = Object.fromEntries(STAGES.map((x) => [x.id, x.label]));
export const PROFILE_LABEL: Record<string, string> = { A: "Rumo ao 70.3", B: "Evolução de performance", C: "Começando no triathlon" };
export const CHANNEL_LABEL: Record<string, string> = {
  equipe: "Cadastro pela equipe (OS)",
  instagram_bora: "Instagram BORA",
  instagram_gabriel: "Instagram Gabriel",
  crazy_do_cerrado: "Ex-atletas do Gabriel",
  indicacao: "Indicação",
  anuncio: "Anúncio",
  evento: "Evento",
  parceiro: "Parceiro",
  direto: "Direto",
};
export const ANSWER_LABEL: Record<string, Record<string, string>> = {
  registration: { registered: "Inscrito", planning: "Pretende se inscrever", start_triathlon: "Quer começar", other_race: "Outra prova" },
  level: { never: "Nunca fez", beginner: "Começando", short_races: "Provas curtas", completed_70_3: "Já fez 70.3", longer: "Distâncias maiores" },
  training: { team_coaching: "Tem assessoria", individual_coach: "Treinador individual", self_planned: "Planilha própria", unstructured: "Sem planejamento", not_started: "Não começou" },
  goal: { first_70_3: "Primeiro 70.3", evolve: "Evoluir", improve_time: "Melhorar tempo", consistency: "Consistência", start_triathlon: "Começar no tri", individual_evaluation: "Avaliação individual" },
};
export const STUDENT = new Set(["payment_confirmed", "active_student"]);
export const COMMERCIAL_LABEL: Record<string, string> = { new: "Novo", in_contact: "Em contato", proposal_sent: "Proposta enviada", won: "Fechou", lost: "Perdido", not_now: "Agora não" };
