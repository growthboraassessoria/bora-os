// Módulo Projetos Bora: pastas, fichas, pendências/decisões/marcos, configurações geridas e deploys.

export const STATUSES = [
  { id: "proposta", label: "Proposta" },
  { id: "em_estruturacao", label: "Em estruturação" },
  { id: "em_validacao", label: "Em validação" },
  { id: "em_execucao", label: "Em execução" },
  { id: "no_ar", label: "No ar" },
  { id: "pausado", label: "Pausado" },
  { id: "encerrado", label: "Encerrado" },
] as const;
export type ProjectStatus = (typeof STATUSES)[number]["id"];
export const STATUS_LABEL = Object.fromEntries(STATUSES.map((s) => [s.id, s.label])) as Record<ProjectStatus, string>;

export type PFolder = { id: string; name: string; sort: number };
export type PLink = { label: string; url: string };

export type PProject = {
  id: string;
  slug: string;
  name: string;
  folderId: string;
  company: string;
  status: ProjectStatus;
  summary: string;
  objective: string;
  whereStopped: string;
  nextStep: string;
  people: string;
  links: PLink[];
  codePath: string | null;
  vercelProject: string | null;
  siteUrl: string | null;
  /** Qual formulário de configuração o OS oferece (ex.: "bora-triathlon"). */
  configSchema: string | null;
  /** Números que o OS sabe mostrar para este projeto. */
  metrics: "triathlon" | "loja" | null;
  updatedAt: string;
  updatedBy: string;
};

export type ItemKind = "pendencia" | "decisao" | "marco";
export type PItem = {
  id: string;
  projectId: string;
  kind: ItemKind;
  text: string;
  why: string | null;
  who: string | null;
  date: string;
  done: boolean;
  createdAt: string;
};

export type PConfig = { projectId: string; key: string; value: unknown; version: number; updatedAt: string; updatedBy: string };
export type PConfigHistory = { projectId: string; key: string; version: number; value: unknown; at: string; by: string };

export type PDeploy = { url: string; state: string; target: string | null; createdAt: string; actor: string | null };
export type PEnvKey = { key: string; target: string[]; type: string };
export type PDeploySnapshot = { projectId: string; at: string; source: "cli" | "api"; deployments: PDeploy[]; env: PEnvKey[] };

export type PSnapshot = {
  mode: "local" | "supabase";
  folders: PFolder[];
  projects: PProject[];
  items: PItem[];
  configs: PConfig[];
  history: PConfigHistory[];
  deploys: PDeploySnapshot[];
};

export type Actor = { id: string | null; name: string };
