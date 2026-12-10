-- 0028 · aplicada em 20/11/2026 no zivjyyapvbbaxkegzqys pela CLI (db query -f, em transação, junto com supabase/manual/2026-11-20-sql-editor.sql) e registrada no histórico.
-- NNNN · Módulo Projetos Bora no BORA OS (PROPOSTA, NÃO APLICADA).
-- Numerar depois das migrations da Loja (0024) e do Triathlon (tri_brasilia, tri_area, os_triathlon), a partir de 0025.
-- Depois de aplicar:
--   1. Project Settings > API > Exposed schemas: incluir "projetos" (o OS usa o service_role nesse schema).
--   2. Importar os projetos do Vault: node scripts/projetos-import.mjs "<vault>" --sql > projetos-seed.sql e rodar o arquivo.
-- O site do Triathlon lê só as configurações públicas pela função public.projetos_site_config (service_role).

create schema if not exists projetos;

create table projetos.folders (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 2 and 60),
  sort int not null default 100,
  created_at timestamptz not null default now()
);

create table projetos.projects (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,79}$'),
  name text not null check (char_length(name) between 2 and 80),
  folder_id uuid not null references projetos.folders(id) on delete restrict,
  company text not null default 'BORA Brasil',
  status text not null default 'em_estruturacao'
    check (status in ('proposta', 'em_estruturacao', 'em_validacao', 'em_execucao', 'no_ar', 'pausado', 'encerrado')),
  summary text not null default '',
  objective text not null default '',
  where_stopped text not null default '',
  next_step text not null default '',
  people text not null default '',
  links jsonb not null default '[]'::jsonb check (jsonb_typeof(links) = 'array'),
  code_path text,
  vercel_project text,
  site_url text check (site_url is null or site_url ~ '^https?://'),
  config_schema text,
  metrics text check (metrics is null or metrics in ('triathlon', 'loja')),
  updated_at timestamptz not null default now(),
  updated_by text not null default ''
);
create index projects_folder_idx on projetos.projects (folder_id);

create table projetos.items (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projetos.projects(id) on delete cascade,
  kind text not null check (kind in ('pendencia', 'decisao', 'marco')),
  text text not null check (char_length(text) between 3 and 500),
  why text,
  who text,
  date date not null default current_date,
  done boolean not null default false,
  created_at timestamptz not null default now(),
  unique (project_id, kind, text)
);
create index items_project_idx on projetos.items (project_id, kind);

-- Configurações geridas de cada site (ex.: comercial, links e treinador do Triathlon), com versão e histórico.
create table projetos.configs (
  project_id uuid not null references projetos.projects(id) on delete cascade,
  key text not null check (key ~ '^[a-z][a-z0-9_]{1,39}$'),
  value jsonb not null,
  version int not null default 1 check (version > 0),
  updated_at timestamptz not null default now(),
  updated_by text not null default '',
  primary key (project_id, key)
);

create table projetos.config_history (
  id bigint generated always as identity primary key,
  project_id uuid not null references projetos.projects(id) on delete cascade,
  key text not null,
  version int not null,
  value jsonb not null,
  at timestamptz not null default now(),
  by text not null default ''
);
create index config_history_idx on projetos.config_history (project_id, at desc);

-- Retrato das publicações e dos NOMES das variáveis da Vercel (nunca valores).
create table projetos.deploy_snapshots (
  project_id uuid primary key references projetos.projects(id) on delete cascade,
  at timestamptz not null default now(),
  source text not null check (source in ('cli', 'api')),
  deployments jsonb not null default '[]'::jsonb,
  env jsonb not null default '[]'::jsonb
);

alter table projetos.folders enable row level security;
alter table projetos.projects enable row level security;
alter table projetos.items enable row level security;
alter table projetos.configs enable row level security;
alter table projetos.config_history enable row level security;
alter table projetos.deploy_snapshots enable row level security;

revoke all on schema projetos from anon, authenticated;
grant usage on schema projetos to service_role;
grant all on all tables in schema projetos to service_role;
grant all on all sequences in schema projetos to service_role;

-- Grava uma configuração só se a versão esperada bater (evita sobrescrever a edição de outra pessoa).
create or replace function projetos.save_config(p_project uuid, p_key text, p_value jsonb, p_expected int, p_by text)
returns jsonb language plpgsql security definer set search_path = projetos, pg_temp as $$
declare
  cur int;
  next_v int;
  row_out projetos.configs;
begin
  select version into cur from projetos.configs where project_id = p_project and key = p_key for update;
  if coalesce(cur, 0) <> p_expected then
    raise exception 'conflito_versao';
  end if;
  next_v := p_expected + 1;
  insert into projetos.configs (project_id, key, value, version, updated_at, updated_by)
  values (p_project, p_key, p_value, next_v, now(), coalesce(p_by, ''))
  on conflict (project_id, key) do update
    set value = excluded.value, version = excluded.version, updated_at = excluded.updated_at, updated_by = excluded.updated_by
  returning * into row_out;
  insert into projetos.config_history (project_id, key, version, value, by) values (p_project, p_key, next_v, p_value, coalesce(p_by, ''));
  return jsonb_build_object(
    'projectId', row_out.project_id, 'key', row_out.key, 'value', row_out.value, 'version', row_out.version,
    'updatedAt', row_out.updated_at, 'updatedBy', row_out.updated_by
  );
end $$;
revoke all on function projetos.save_config(uuid, text, jsonb, int, text) from public, anon, authenticated;
grant execute on function projetos.save_config(uuid, text, jsonb, int, text) to service_role;

-- Leitura do site: só as chaves públicas do projeto pedido, por slug. Fica em public para o site não precisar
-- expor o schema projetos; continua só para service_role.
create or replace function public.projetos_site_config(p_slug text)
returns jsonb language sql stable security definer set search_path = projetos, pg_temp as $$
  select coalesce(jsonb_object_agg(c.key, jsonb_build_object('value', c.value, 'version', c.version)), '{}'::jsonb)
  from projetos.configs c join projetos.projects p on p.id = c.project_id
  where p.slug = p_slug and c.key in ('commercial', 'links', 'coach');
$$;
revoke all on function public.projetos_site_config(text) from public, anon, authenticated;
grant execute on function public.projetos_site_config(text) to service_role;

-- Permissões do módulo, no padrão dos módulos Loja e Triathlon.
insert into os.permissions (key, module, label, description, sensitive, sort) values
  ('proj.read', 'proj', 'Ver Projetos Bora', 'Pastas, fichas, pendências, decisões e marcos dos projetos da BORA.', false, 700),
  ('proj.edit', 'proj', 'Editar projetos', 'Criar e renomear pastas, editar fichas, pendências, decisões e marcos.', false, 710),
  ('proj.config.edit', 'proj', 'Mudar configurações dos sites', 'Preços, oferta, cupom, links de pagamento e contatos que vão ao ar. Pede o código do autenticador.', true, 720),
  ('proj.deploys.read', 'proj', 'Ver deploys e ambiente', 'Publicações da Vercel e nomes das variáveis de ambiente (nunca os valores).', false, 730)
on conflict (key) do nothing;

insert into os.role_permissions (role_id, permission_key)
select r.id, p.key from os.roles r cross join os.permissions p
where p.module = 'proj' and r.slug in ('owner', 'admin')
on conflict do nothing;
