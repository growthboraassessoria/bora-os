-- 0038 · Gestão de candidatos do BORA Triathlon no OS: responsável, próximo passo, motivo de perda e histórico de contatos.
-- Só o servidor do OS (service_role) lê e escreve. Nada é apagado.

alter table tri.leads
  add column if not exists owner_id uuid,
  add column if not exists owner_name text,
  add column if not exists next_action_at timestamptz,
  add column if not exists next_action text,
  add column if not exists lost_reason text,
  add column if not exists last_touch_at timestamptz;

create index if not exists leads_next_action_idx on tri.leads (next_action_at) where next_action_at is not null;
create index if not exists leads_owner_idx on tri.leads (owner_id);

create table if not exists tri.lead_notes (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references tri.leads(id) on delete cascade,
  kind text not null check (kind in ('nota', 'whatsapp', 'ligacao', 'email', 'reuniao', 'sistema')),
  body text not null check (char_length(body) between 1 and 2000),
  author_id uuid,
  author_name text,
  created_at timestamptz not null default now()
);
create index if not exists lead_notes_lead_idx on tri.lead_notes (lead_id, created_at desc);

alter table tri.lead_notes enable row level security;
revoke all on tri.lead_notes from anon, authenticated;
grant all on tri.lead_notes to service_role;
