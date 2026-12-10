import type { Perm } from "@/lib/perms";

// any: além da permissão, basta ter UMA destas marcas (ex.: "rtb:coach" = papel do Road to Boston, vindo do layout).
export type NavItem = { href: string; label: string; perm?: Perm; exact?: boolean; any?: string[] };
export type NavModule = { id: string; label: string; href: string; icon: "builder" | "mcp" | "admin" | "conta" | "operador" | "loja" | "tri" | "proj" | "boston"; items: NavItem[] };

export const MODULES: NavModule[] = [
  {
    id: "operador",
    label: "Operador",
    href: "/operador",
    icon: "operador",
    items: [{ href: "/operador", label: "Validar entrada", exact: true }],
  },
  {
    id: "builder",
    label: "Builder",
    href: "/builder",
    icon: "builder",
    items: [
      { href: "/builder", label: "Painel", perm: "builder.dashboard.read", exact: true },
      { href: "/builder/cadastros", label: "Cadastros", perm: "builder.leads.read" },
      { href: "/builder/checkins", label: "Check-ins", perm: "builder.leads.read" },
      { href: "/builder/indicacoes", label: "Indicações", perm: "builder.referrals.read" },
      { href: "/builder/origem", label: "Origem", perm: "builder.analytics.read" },
      { href: "/builder/cidades", label: "Cidades", perm: "builder.dashboard.read" },
      { href: "/builder/qualificacao", label: "Qualificação", perm: "builder.analytics.read" },
      { href: "/builder/eventos", label: "Ao vivo", perm: "builder.analytics.read" },
      { href: "/builder/conteudo", label: "Conteúdo e SEO", perm: "builder.sites.read" },
      { href: "/builder/configuracoes", label: "Configurações", perm: "builder.sites.read" },
    ],
  },
  {
    id: "loja",
    label: "Loja",
    href: "/loja",
    icon: "loja",
    items: [
      { href: "/loja", label: "Painel", perm: "loja.dashboard.read", exact: true },
      { href: "/loja/pedidos", label: "Pedidos", perm: "loja.orders.read" },
      { href: "/loja/retirada", label: "Retirada no evento", perm: "loja.pickup" },
      { href: "/loja/pagamentos", label: "Pagamentos", perm: "loja.orders.read" },
      { href: "/loja/pagarme", label: "Pagar.me · regras", perm: "loja.dashboard.read" },
      { href: "/loja/carrinhos", label: "Carrinhos abandonados", perm: "loja.orders.read" },
      { href: "/loja/produtos", label: "Produtos", perm: "loja.dashboard.read" },
      { href: "/loja/colecoes", label: "Coleções", perm: "loja.dashboard.read" },
      { href: "/loja/estoque", label: "Inventário", perm: "loja.dashboard.read" },
      { href: "/loja/descontos", label: "Descontos", perm: "loja.dashboard.read" },
      { href: "/loja/analytics", label: "Analytics", perm: "loja.dashboard.read" },
      { href: "/loja/configuracoes", label: "Configurações", perm: "loja.dashboard.read" },
    ],
  },
  {
    id: "tri",
    label: "Triathlon",
    href: "/triathlon",
    icon: "tri",
    items: [
      { href: "/triathlon", label: "Painel", perm: "tri.dashboard.read", exact: true },
      { href: "/triathlon/atletas", label: "Candidatos", perm: "tri.leads.read" },
      { href: "/triathlon/integracao", label: "Integração (Audacia)", perm: "tri.leads.read" },
      { href: "/triathlon/atletas/novo", label: "Cadastrar atleta", perm: "tri.leads.manage" },
      { href: "/triathlon/area", label: "Área do atleta e benefícios", perm: "tri.dashboard.read" },
    ],
  },
  {
    id: "boston",
    label: "Road to Boston",
    href: "/boston",
    icon: "boston",
    items: [
      { href: "/boston", label: "Visão geral", perm: "boston.read", any: ["rtb:super_admin", "rtb:growth", "rtb:technical_director", "rtb:commercial", "rtb:coach", "rtb:membership_verifier"], exact: true },
      { href: "/boston/triagem", label: "Triagem e SLA", perm: "boston.read", any: ["rtb:super_admin", "rtb:technical_director"] },
      { href: "/boston/candidatos", label: "Candidatos", perm: "boston.read", any: ["rtb:super_admin", "rtb:technical_director", "rtb:coach", "rtb:commercial", "rtb:membership_verifier"] },
      { href: "/boston/alunos", label: "Vínculo BORA", perm: "boston.read", any: ["rtb:super_admin", "rtb:membership_verifier", "rtb:technical_director"] },
      { href: "/boston/comercial", label: "Comercial", perm: "boston.read", any: ["rtb:super_admin", "rtb:commercial"] },
      { href: "/boston/jornadas", label: "Jornadas", perm: "boston.read", any: ["rtb:super_admin", "rtb:technical_director", "rtb:coach"] },
      { href: "/boston/testes", label: "Testes", perm: "boston.read", any: ["rtb:super_admin", "rtb:technical_director", "rtb:coach"] },
      { href: "/boston/rankings", label: "Rankings", perm: "boston.read", any: ["rtb:super_admin", "rtb:technical_director"] },
      { href: "/boston/beneficios", label: "Benefícios", perm: "boston.read", any: ["rtb:super_admin", "rtb:growth"] },
      { href: "/boston/parceiros", label: "Parceiros", perm: "boston.read", any: ["rtb:super_admin", "rtb:growth"] },
      { href: "/boston/resgates", label: "Resgates", perm: "boston.read", any: ["rtb:super_admin", "rtb:growth", "rtb:partner_operator"] },
      { href: "/boston/comunicacoes", label: "Comunicações", perm: "boston.read", any: ["rtb:super_admin", "rtb:growth"] },
      { href: "/boston/analytics", label: "Analytics", perm: "boston.read", any: ["rtb:super_admin", "rtb:growth", "rtb:technical_director"] },
      { href: "/boston/configuracoes", label: "Configurações", perm: "boston.read", any: ["rtb:super_admin", "rtb:technical_director"] },
      { href: "/boston/auditoria", label: "Auditoria", perm: "boston.read", any: ["rtb:super_admin"] },
    ],
  },
  {
    id: "proj",
    label: "Projetos Bora",
    href: "/projetos",
    icon: "proj",
    items: [{ href: "/projetos", label: "Pastas e projetos", perm: "proj.read" }],
  },
  {
    id: "mcp",
    label: "MCP",
    href: "/mcp",
    icon: "mcp",
    items: [
      { href: "/mcp", label: "Conexões", exact: true },
      { href: "/mcp/ferramentas", label: "Ferramentas" },
      { href: "/mcp/chamadas", label: "Chamadas", perm: "mcp.calls.read" },
    ],
  },
  {
    id: "admin",
    label: "Admin",
    href: "/admin/membros",
    icon: "admin",
    items: [
      { href: "/admin/membros", label: "Membros", perm: "admin.members.manage" },
      { href: "/admin/papeis", label: "Papéis e permissões", perm: "admin.roles.manage" },
      { href: "/admin/auditoria", label: "Auditoria", perm: "admin.audit.read" },
    ],
  },
  {
    id: "conta",
    label: "Minha conta",
    href: "/conta",
    icon: "conta",
    items: [{ href: "/conta", label: "Segurança", exact: true }],
  },
];

/** O item aparece se a pessoa tem a permissão (quando há) e pelo menos uma das marcas de `any` (quando há). */
export function itemAllowed(i: NavItem, has: Set<string>) {
  return (!i.perm || has.has(i.perm)) && (!i.any || i.any.some((x) => has.has(x)));
}
