// Configuração gerida do BORA Triathlon 70.3 (site borade70ponto3). O site lê estes valores pelo banco;
// sem valor salvo, vale o padrão abaixo (igual ao código do site em 20/11/2026).
import { z } from "zod";

const planId = z.enum(["anual", "semestral", "trimestral", "mensal"]);
const httpsOrEmpty = z.string().trim().max(300).refine((v) => v === "" || /^https:\/\//.test(v), "Use um link https.");
const isoOrEmpty = z.string().trim().max(40).refine((v) => v === "" || !Number.isNaN(new Date(v).getTime()), "Data inválida.");

export const commercialSchema = z.object({
  pricingApproved: z.boolean(),
  pricingVisible: z.boolean(),
  plans: z
    .array(
      z.object({
        id: planId,
        name: z.string().trim().min(2).max(30),
        monthlyPrice: z.number().min(0).max(100000),
        upfrontPix: z.number().min(0).max(1000000).nullable(),
        months: z.number().int().min(1).max(36),
        billingNote: z.string().trim().max(80),
        extras: z.array(z.string().trim().min(1).max(60)).max(8),
        highlight: z.boolean(),
      }),
    )
    .length(4),
  benefits: z.array(z.object({ id: z.string().trim().min(1).max(30), label: z.string().trim().min(2).max(60), approved: z.boolean() })).max(12),
  blackFriday: z.object({
    enabled: z.boolean(),
    discountType: z.enum(["percent", "amount"]),
    discountValue: z.number().min(0).max(100000),
    discountApproved: z.boolean(),
    pixRule: z.enum(["not_defined", "applies_to_upfront", "monthly_only"]),
    offerStartAt: isoOrEmpty,
    offerEndAt: isoOrEmpty,
  }),
  coupon: z.object({
    enabled: z.boolean(),
    code: z.string().trim().toUpperCase().max(24).refine((v) => v === "" || /^[A-Z0-9][A-Z0-9-]{2,23}$/.test(v), "Código com letras, números e hífen."),
    startAt: isoOrEmpty,
    endAt: isoOrEmpty,
    stackable: z.boolean(),
  }),
  checkoutUrls: z.object({ anual: httpsOrEmpty, semestral: httpsOrEmpty, trimestral: httpsOrEmpty, mensal: httpsOrEmpty }),
});
export type CommercialConfig = z.infer<typeof commercialSchema>;

export const linksSchema = z.object({
  teamWhatsapp: z.string().trim().max(200).refine((v) => v === "" || /^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(v), "Use https://wa.me/55DDDNÚMERO."),
  privacy: httpsOrEmpty,
  terms: httpsOrEmpty,
  boraIdLogin: httpsOrEmpty,
  /** Grupo do projeto (WhatsApp) mostrado ao terminar o cadastro. */
  groupUrl: z.string().trim().max(200).refine((v) => v === "" || /^https:\/\/(chat\.whatsapp\.com|wa\.me|api\.whatsapp\.com)\//.test(v), "Use o link de convite do grupo (https://chat.whatsapp.com/…).").default(""),
  /** off = não mostra · popup = janela com o botão do grupo · redirect = leva direto ao grupo. */
  groupMode: z.enum(["off", "popup", "redirect"]).default("off"),
  /** Compra mostrada só na área logada do atleta (o valor não vai para a página pública). */
  buyUrl: z.string().trim().max(300).refine((v) => v === "" || /^https:\/\//.test(v), "Use um link https.").default(""),
  buyPlan: z.string().trim().max(80).default(""),
  buyTotal: z.number().min(0).max(100000).default(0),
  buyInstallments: z.number().int().min(1).max(24).default(1),
  /** Pop-up de compra ao abrir Meu progresso (uma vez por dia). */
  buyPopup: z.boolean().default(true),
});
export type LinksConfig = z.infer<typeof linksSchema>;

export const coachSchema = z.object({
  bio: z.array(z.object({ id: z.string().min(1).max(30), label: z.string().trim().min(2).max(40), value: z.string().trim().min(2).max(140), verified: z.boolean() })).max(10),
});
export type CoachConfig = z.infer<typeof coachSchema>;

export const TRI_DEFAULTS = {
  commercial: {
    pricingApproved: true,
    pricingVisible: false,
    plans: [
      { id: "anual", name: "Anual", monthlyPrice: 385, upfrontPix: 4620, months: 12, billingNote: "R$ 4.620 à vista no Pix", extras: ["Camiseta BORA", "Sorteios e prêmios especiais"], highlight: true },
      { id: "semestral", name: "Semestral", monthlyPrice: 408, upfrontPix: 2448, months: 6, billingNote: "R$ 2.448 à vista no Pix", extras: ["Camiseta BORA", "Sorteios e prêmios especiais"], highlight: false },
      { id: "trimestral", name: "Trimestral", monthlyPrice: 432, upfrontPix: 1296, months: 3, billingNote: "R$ 1.296 à vista no Pix", extras: [], highlight: false },
      { id: "mensal", name: "Mensal", monthlyPrice: 466, upfrontPix: null, months: 1, billingNote: "mês a mês no cartão", extras: [], highlight: false },
    ],
    benefits: [
      { id: "individual", label: "Treino individual", approved: true },
      { id: "runy", label: "App Runy", approved: true },
      { id: "coach", label: "Seu treinador junto", approved: true },
      { id: "raceday", label: "Estrutura da BORA no dia da prova", approved: true },
    ],
    blackFriday: { enabled: false, discountType: "percent", discountValue: 0, discountApproved: false, pixRule: "not_defined", offerStartAt: "2026-11-27T00:00:00-03:00", offerEndAt: "" },
    coupon: { enabled: false, code: "", startAt: "", endAt: "", stackable: false },
    checkoutUrls: { anual: "", semestral: "", trimestral: "", mensal: "" },
  } satisfies CommercialConfig,
  links: { teamWhatsapp: "", privacy: "", terms: "", boraIdLogin: "https://cpn.boraassessoria.com/entrar", groupUrl: "", groupMode: "off", buyUrl: "https://www.runyapp.com/checkout/bora-assessoria/SD28PE87", buyPlan: "Plano quadrimestral", buyTotal: 1540, buyInstallments: 4, buyPopup: true } satisfies LinksConfig,
  coach: {
    bio: [
      { id: "role", label: "Função", value: "Treinador de triathlon da BORA em Brasília", verified: true },
      { id: "city", label: "Base", value: "Brasília, DF", verified: true },
      { id: "coord", label: "Coordenação", value: "Lucas Resende, coordenação técnica", verified: true },
      { id: "races", label: "IRONMAN 70.3", value: "7 participações · melhor marca de 4h24 no 70.3 Brasília", verified: true },
      { id: "podiums", label: "Pódios", value: "5 pódios gerais na Copa Brasília de Triathlon · pódio no GP Xtreme Penha", verified: true },
      { id: "athlete", label: "Como atleta", value: "Compete no triathlon desde 2022", verified: true },
    ],
  } satisfies CoachConfig,
};

export const TRI_SECTIONS = {
  commercial: { label: "Comercial", desc: "Planos e preços, benefícios, Black Friday, cupom do Gabriel e links de pagamento.", schema: commercialSchema },
  links: { label: "Links e contato", desc: "WhatsApp da equipe, aviso de privacidade, termos e fluxo do BORA ID.", schema: linksSchema },
  coach: { label: "Treinador", desc: "Fatos da apresentação do Gabriel. Só os confirmados aparecem no site.", schema: coachSchema },
} as const;
export type TriKey = keyof typeof TRI_SECTIONS;

/** Variáveis que o site precisa para funcionar por completo (para a aba de ambiente). */
export const TRI_REQUIRED_ENV = [
  { key: "NEXT_PUBLIC_SITE_URL", why: "Endereço público (canonical, Open Graph)" },
  { key: "TRI_SESSION_SECRET", why: "Sessão do diagnóstico e da área do atleta" },
  { key: "SUPABASE_URL", why: "Banco do BORA OS (grava leads)" },
  { key: "SUPABASE_SERVICE_ROLE_KEY", why: "Banco do BORA OS (grava leads)" },
  { key: "NEXT_PUBLIC_GOOGLE_MAPS_API_KEY", why: "Mapas dos percursos" },
  { key: "RESEND_API_KEY", why: "E-mail com o código da área do atleta" },
  { key: "TRI_EMAIL_FROM", why: "Remetente do e-mail" },
  { key: "TRI_ADMIN_PASSWORD", why: "Painel de benefícios do site" },
  { key: "TRI_REVALIDATE_SECRET", why: "Atualizar o site na hora em que o OS salva uma configuração" },
];
