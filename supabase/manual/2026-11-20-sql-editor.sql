-- BORA OS · 20/11/2026 · colar inteiro no Supabase → SQL Editor (projeto zivjyyapvbbaxkegzqys) e clicar em Run.
-- Tudo numa transação: se der erro em qualquer linha, nada fica gravado.
-- A migration de segurança 20261030122606 já foi aplicada pelo script; aqui só entra no histórico.

begin;

-- ================================================================ 0025_tri_brasilia
-- 0025 · PRONTA, NÃO APLICADA. Em 20/11/2026 a aplicação no zivjyyapvbbaxkegzqys foi bloqueada pelo modo automático; aplicar com supabase db query --linked -f (em transação) + supabase migration repair 0025 --status applied. Nunca db push.
-- NNNN · BORA Triathlon 70.3 Brasília (PROPOSTA, NÃO APLICADA)
-- Banco: o mesmo do BORA OS e da LP (zivjyyapvbbaxkegzqys). O BORA OS é dono das migrations:
-- antes de aplicar, copiar para "BORA OS/supabase/migrations" com o próximo número livre e rodar lá.
--
-- Desenho
-- * Uma pessoa = um atleta (tri.athletes), ligado ao BORA ID existente (public.leads.bora_number) quando
--   e-mail E telefone batem no mesmo cadastro. Um só batendo = "possible" (a equipe confere no OS). Nunca cria
--   cadastro em public.leads (lá CEP e cidade são obrigatórios e pertencem à campanha nacional).
-- * Cada relação com a BORA vira uma linha em tri.leads (uma por campanha), sem sobrescrever dados válidos.
-- * Respostas guardadas em jsonb (rascunho) e uma linha por pergunta (tri.assessment_answers) para análise.
-- * Tudo fechado por RLS. Só a chave de serviço (servidor da página e BORA OS) executa as funções.

create schema if not exists tri;

-- ── Pessoas ────────────────────────────────────────────────────────────────
create table tri.athletes (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text not null,
  phone text not null check (phone ~ '^\d{10,11}$'),
  bora_lead_id uuid references public.leads(id) on delete set null,
  bora_id_match text not null default 'none' check (bora_id_match in ('confirmed','possible','none')),
  city text,
  state text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index athletes_email_phone_key on tri.athletes (lower(email), phone);
create index athletes_email_idx on tri.athletes (lower(email));
create index athletes_phone_idx on tri.athletes (phone);

-- ── Relação com a campanha (lead) ──────────────────────────────────────────
create table tri.leads (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references tri.athletes(id) on delete cascade,
  campaign_id text not null,
  stage text not null default 'lead_registered' check (stage in (
    'lead_registered','assessment_completed','evaluation_requested','proposal_received',
    'checkout_started','payment_confirmed','active_student')),
  commercial_status text not null default 'new' check (commercial_status in ('new','in_contact','proposal_sent','won','lost','not_now')),
  profile text check (profile in ('A','B','C')),
  registered_without_coach boolean not null default false,
  beginner boolean not null default false,
  experienced boolean not null default false,
  needs_bike boolean not null default false,
  coupon text,
  -- atribuição
  utm_source text, utm_medium text, utm_campaign text, utm_content text, utm_term text,
  referral_code text,
  channel text,
  via_coach boolean not null default false,
  landing_page text,
  referrer text,
  first_visit_at timestamptz,
  ip_hash text,
  user_agent text,
  idempotency_key uuid unique,
  revenue numeric(10,2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (athlete_id, campaign_id)
);
create index tri_leads_campaign_stage_idx on tri.leads (campaign_id, stage);
create index tri_leads_channel_idx on tri.leads (campaign_id, channel);

-- ── Consentimentos (por finalidade, com versão do texto) ──────────────────
create table tri.consents (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references tri.leads(id) on delete cascade,
  purpose text not null check (purpose in ('privacy_notice','service_contact','marketing')),
  granted boolean not null,
  version text not null,
  source text not null default 'triathlon-brasilia-form',
  created_at timestamptz not null default now()
);
create index tri_consents_lead_idx on tri.consents (lead_id, purpose, created_at desc);

-- ── Diagnóstico ────────────────────────────────────────────────────────────
create table tri.assessments (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references tri.leads(id) on delete cascade,
  answers jsonb not null default '{}'::jsonb,
  current_step int not null default 2,
  status text not null default 'in_progress' check (status in ('in_progress','completed','abandoned')),
  result jsonb,
  rules_version text,
  completion_key uuid unique,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);
create index tri_assessments_lead_idx on tri.assessments (lead_id, status);

create table tri.assessment_answers (
  assessment_id uuid not null references tri.assessments(id) on delete cascade,
  question_id text not null,
  value text not null,
  answered_at timestamptz not null default now(),
  primary key (assessment_id, question_id)
);

-- ── Pedidos de contato, cupons, pagamentos e eventos ──────────────────────
create table tri.contact_requests (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references tri.leads(id) on delete cascade,
  assessment_id uuid references tri.assessments(id) on delete set null,
  reason text not null check (reason in ('program_70_3','technical_team','start_journey','proposal','plan_interest')),
  plan_id text,
  preferred_period text,
  idempotency_key uuid unique not null,
  created_at timestamptz not null default now(),
  unique (lead_id, reason)
);

create table tri.coupon_log (
  id bigint generated always as identity primary key,
  lead_id uuid references tri.leads(id) on delete cascade,
  code text not null,
  status text not null,
  created_at timestamptz not null default now()
);

create table tri.payments (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references tri.leads(id) on delete restrict,
  provider text not null,
  provider_ref text not null unique,
  amount numeric(10,2) not null,
  plan_id text,
  paid_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table tri.events (
  id bigint generated always as identity primary key,
  name text not null,
  campaign_id text not null,
  lead_id uuid references tri.leads(id) on delete set null,
  session_id text,
  utm_source text, utm_medium text, utm_campaign text,
  referral_code text,
  assessment_profile text,
  path text,
  props jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index tri_events_name_time_idx on tri.events (campaign_id, name, created_at);

-- ── Segurança: RLS ligado e nenhuma política = nada para anon/authenticated ──
alter table tri.athletes enable row level security;
alter table tri.leads enable row level security;
alter table tri.consents enable row level security;
alter table tri.assessments enable row level security;
alter table tri.assessment_answers enable row level security;
alter table tri.contact_requests enable row level security;
alter table tri.coupon_log enable row level security;
alter table tri.payments enable row level security;
alter table tri.events enable row level security;
revoke all on schema tri from anon, authenticated;
revoke all on all tables in schema tri from anon, authenticated;
grant usage on schema tri to service_role;
grant all on all tables in schema tri to service_role;
grant usage, select on all sequences in schema tri to service_role;

-- ── Funções (chamadas pelo adaptador via /rest/v1/rpc) ─────────────────────
create or replace function tri._stage_rank(s text) returns int language sql immutable as $$
  select array_position(array['lead_registered','assessment_completed','evaluation_requested','proposal_received',
    'checkout_started','payment_confirmed','active_student'], s)
$$;

create or replace function public.tri_identify(p jsonb) returns jsonb
language plpgsql security definer set search_path = tri, public as $$
declare
  v_email text := lower(trim(p->>'email'));
  v_phone text := p->>'whatsapp';
  v_campaign text := p->>'campaign_id';
  v_both public.leads%rowtype;
  v_one uuid;
  v_match text := 'none';
  v_bora_lead uuid;
  v_athlete tri.athletes%rowtype;
  v_lead tri.leads%rowtype;
  v_returning boolean := false;
  v_a tri.assessments%rowtype;
  a jsonb := coalesce(p->'attribution', '{}'::jsonb);
begin
  -- BORA ID: os dois dados no mesmo cadastro = confirmado; só um = possível (não revela ao visitante).
  select * into v_both from public.leads l
   where lower(l.email) = v_email and l.phone = v_phone and l.anonymized_at is null limit 1;
  if found then v_match := 'confirmed'; v_bora_lead := v_both.id;
  else
    select id into v_one from public.leads l
     where (lower(l.email) = v_email or l.phone = v_phone) and l.anonymized_at is null limit 1;
    if v_one is not null then v_match := 'possible'; v_bora_lead := v_one; end if;
  end if;

  select * into v_athlete from tri.athletes where lower(email) = v_email and phone = v_phone;
  if not found then
    insert into tri.athletes (full_name, email, phone, bora_lead_id, bora_id_match)
    values (trim(p->>'full_name'), v_email, v_phone, v_bora_lead, v_match)
    returning * into v_athlete;
  elsif v_athlete.bora_lead_id is null and v_bora_lead is not null then
    -- só completa o vínculo; não sobrescreve dado válido
    update tri.athletes set bora_lead_id = v_bora_lead, bora_id_match = v_match, updated_at = now()
     where id = v_athlete.id returning * into v_athlete;
  end if;

  select * into v_lead from tri.leads where athlete_id = v_athlete.id and campaign_id = v_campaign;
  if found then
    v_returning := true;
  else
    insert into tri.leads (athlete_id, campaign_id, coupon, utm_source, utm_medium, utm_campaign, utm_content, utm_term,
      referral_code, channel, via_coach, landing_page, referrer, first_visit_at, ip_hash, user_agent, idempotency_key)
    values (v_athlete.id, v_campaign, a->>'couponInformed', a->>'utmSource', a->>'utmMedium', a->>'utmCampaign',
      a->>'utmContent', a->>'utmTerm', a->>'referralCode', a->>'channel', coalesce((a->>'viaCoach')::boolean, false),
      a->>'landingPage', a->>'referrer', nullif(a->>'firstVisitAt','')::timestamptz, p->>'ip_hash', p->>'user_agent',
      (p->>'idempotency_key')::uuid)
    on conflict (idempotency_key) do nothing
    returning * into v_lead;
    if v_lead.id is null then
      select * into v_lead from tri.leads where idempotency_key = (p->>'idempotency_key')::uuid;
    end if;
  end if;

  insert into tri.consents (lead_id, purpose, granted, version) values
    (v_lead.id, 'privacy_notice', coalesce((p->'consents'->>'privacy')::boolean, false), p->>'consent_version'),
    (v_lead.id, 'service_contact', coalesce((p->'consents'->>'serviceContact')::boolean, false), p->>'consent_version'),
    (v_lead.id, 'marketing', coalesce((p->'consents'->>'marketing')::boolean, false), p->>'consent_version');

  select * into v_a from tri.assessments where lead_id = v_lead.id and status <> 'completed' order by started_at desc limit 1;
  if not found then
    insert into tri.assessments (lead_id) values (v_lead.id) returning * into v_a;
  end if;

  return jsonb_build_object(
    'leadId', v_lead.id, 'athleteId', v_athlete.id, 'assessmentId', v_a.id,
    'boraId', case when v_athlete.bora_id_match = 'confirmed'
                   then (select '#' || lpad(bora_number::text, 4, '0') from public.leads where id = v_athlete.bora_lead_id) end,
    'boraIdMatch', v_athlete.bora_id_match, 'returning', v_returning,
    'resumeStep', v_a.current_step, 'answers', v_a.answers);
end $$;

create or replace function public.tri_save_progress(p_lead uuid, p_assessment uuid, p_answers jsonb, p_step int) returns void
language sql security definer set search_path = tri, public as $$
  update tri.assessments
     set answers = answers || coalesce(p_answers, '{}'::jsonb),
         current_step = greatest(current_step, p_step), updated_at = now()
   where id = p_assessment and lead_id = p_lead and status <> 'completed';
$$;

create or replace function public.tri_complete(p_lead uuid, p_assessment uuid, p_answers jsonb, p_result jsonb, p_attribution jsonb, p_key uuid)
returns void language plpgsql security definer set search_path = tri, public as $$
declare v_status text;
begin
  select status into v_status from tri.assessments where id = p_assessment and lead_id = p_lead for update;
  if v_status is null then raise exception 'assessment_not_found'; end if;
  if v_status = 'completed' then return; end if; -- idempotente
  update tri.assessments set answers = p_answers, result = p_result, rules_version = p_result->>'rulesVersion',
         status = 'completed', completed_at = now(), completion_key = p_key, updated_at = now()
   where id = p_assessment;
  insert into tri.assessment_answers (assessment_id, question_id, value)
  select p_assessment, key, value #>> '{}' from jsonb_each(p_answers) where value is not null and value <> 'null'::jsonb
  on conflict (assessment_id, question_id) do update set value = excluded.value, answered_at = now();
  update tri.leads l set
     profile = p_result->>'profile',
     registered_without_coach = coalesce((p_result->'flags'->>'registeredWithoutCoach')::boolean, false),
     beginner = coalesce((p_result->'flags'->>'beginner')::boolean, false),
     experienced = coalesce((p_result->'flags'->>'experienced')::boolean, false),
     needs_bike = coalesce((p_result->'flags'->>'needsBike')::boolean, false),
     channel = coalesce(l.channel, p_attribution->>'channel'),
     stage = case when tri._stage_rank(l.stage) < tri._stage_rank('assessment_completed') then 'assessment_completed' else l.stage end,
     updated_at = now()
   where l.id = p_lead;
  update tri.athletes t set city = coalesce(t.city, p_answers->>'city'), state = coalesce(t.state, p_answers->>'state'), updated_at = now()
   where t.id = (select athlete_id from tri.leads where id = p_lead);
end $$;

create or replace function public.tri_get_session(p_lead uuid, p_assessment uuid) returns jsonb
language sql stable security definer set search_path = tri, public as $$
  select jsonb_build_object('firstName', split_part(t.full_name, ' ', 1), 'answers', a.answers, 'step', a.current_step,
    'status', a.status,
    'boraId', case when t.bora_id_match = 'confirmed' then (select '#' || lpad(bora_number::text, 4, '0') from public.leads where id = t.bora_lead_id) end)
  from tri.assessments a join tri.leads l on l.id = a.lead_id join tri.athletes t on t.id = l.athlete_id
  where a.id = p_assessment and a.lead_id = p_lead
$$;

create or replace function public.tri_get_result(p_lead uuid, p_assessment uuid) returns jsonb
language sql stable security definer set search_path = tri, public as $$
  select jsonb_build_object('firstName', split_part(t.full_name, ' ', 1), 'fullName', t.full_name, 'answers', a.answers,
    'result', a.result, 'stage', l.stage, 'coupon', l.coupon, 'completedAt', a.completed_at,
    'contactRequestedAt', (select min(created_at) from tri.contact_requests c where c.lead_id = l.id),
    'boraId', case when t.bora_id_match = 'confirmed' then (select '#' || lpad(bora_number::text, 4, '0') from public.leads where id = t.bora_lead_id) end)
  from tri.assessments a join tri.leads l on l.id = a.lead_id join tri.athletes t on t.id = l.athlete_id
  where a.id = p_assessment and a.lead_id = p_lead and a.status = 'completed'
$$;

create or replace function public.tri_request_contact(p_lead uuid, p_assessment uuid, p_reason text, p_plan text, p_period text, p_key uuid)
returns jsonb language plpgsql security definer set search_path = tri, public as $$
declare v_id uuid; v_dup boolean := false;
begin
  select id into v_id from tri.contact_requests where idempotency_key = p_key or (lead_id = p_lead and reason = p_reason) limit 1;
  if v_id is not null then v_dup := true;
  else
    insert into tri.contact_requests (lead_id, assessment_id, reason, plan_id, preferred_period, idempotency_key)
    values (p_lead, p_assessment, p_reason, p_plan, p_period, p_key) returning id into v_id;
    update tri.leads set stage = 'evaluation_requested', updated_at = now()
     where id = p_lead and tri._stage_rank(stage) < tri._stage_rank('evaluation_requested');
  end if;
  return jsonb_build_object('requestId', v_id, 'duplicate', v_dup);
end $$;

create or replace function public.tri_record_coupon(p_lead uuid, p_code text, p_status text) returns void
language plpgsql security definer set search_path = tri, public as $$
begin
  insert into tri.coupon_log (lead_id, code, status) values (p_lead, upper(p_code), p_status);
  if p_lead is not null and p_status in ('valid','registered') then
    update tri.leads set coupon = upper(p_code), updated_at = now() where id = p_lead;
  end if;
end $$;

create or replace function public.tri_record_checkout(p_lead uuid, p_plan text) returns void
language sql security definer set search_path = tri, public as $$
  update tri.leads set stage = 'checkout_started', updated_at = now()
   where id = p_lead and tri._stage_rank(stage) < tri._stage_rank('checkout_started');
$$;

create or replace function public.tri_get_stage(p_lead uuid) returns text
language sql stable security definer set search_path = tri, public as $$
  select stage from tri.leads where id = p_lead
$$;

create or replace function public.tri_confirm_payment(p_lead uuid, p_provider text, p_ref text, p_amount numeric, p_plan text, p_paid_at timestamptz)
returns void language plpgsql security definer set search_path = tri, public as $$
begin
  insert into tri.payments (lead_id, provider, provider_ref, amount, plan_id, paid_at)
  values (p_lead, p_provider, p_ref, p_amount, p_plan, p_paid_at) on conflict (provider_ref) do nothing;
  update tri.leads set stage = 'payment_confirmed', commercial_status = 'won', revenue = coalesce(revenue, 0) + p_amount, updated_at = now()
   where id = p_lead and tri._stage_rank(stage) < tri._stage_rank('payment_confirmed');
end $$;

create or replace function public.tri_record_event(p jsonb) returns void
language sql security definer set search_path = tri, public as $$
  insert into tri.events (name, campaign_id, lead_id, session_id, utm_source, utm_medium, utm_campaign, referral_code, assessment_profile, path, props)
  values (p->>'name', p->>'campaignId', nullif(p->>'leadId','')::uuid, p->>'sessionId', p->>'utmSource', p->>'utmMedium',
          p->>'utmCampaign', p->>'referralCode', p->>'assessmentProfile', p->>'path', coalesce(p->'props', '{}'::jsonb));
$$;

revoke execute on function public.tri_identify(jsonb), public.tri_save_progress(uuid,uuid,jsonb,int),
  public.tri_complete(uuid,uuid,jsonb,jsonb,jsonb,uuid), public.tri_get_session(uuid,uuid), public.tri_get_result(uuid,uuid),
  public.tri_request_contact(uuid,uuid,text,text,text,uuid), public.tri_record_coupon(uuid,text,text),
  public.tri_record_checkout(uuid,text), public.tri_get_stage(uuid),
  public.tri_confirm_payment(uuid,text,text,numeric,text,timestamptz), public.tri_record_event(jsonb)
  from public, anon, authenticated;
grant execute on function public.tri_identify(jsonb), public.tri_save_progress(uuid,uuid,jsonb,int),
  public.tri_complete(uuid,uuid,jsonb,jsonb,jsonb,uuid), public.tri_get_session(uuid,uuid), public.tri_get_result(uuid,uuid),
  public.tri_request_contact(uuid,uuid,text,text,text,uuid), public.tri_record_coupon(uuid,text,text),
  public.tri_record_checkout(uuid,text), public.tri_get_stage(uuid),
  public.tri_confirm_payment(uuid,text,text,numeric,text,timestamptz), public.tri_record_event(jsonb)
  to service_role;

-- ── Views do painel (lidas pelo BORA OS com a chave de serviço) ───────────
create or replace view tri.v_funnel_daily as
select date_trunc('day', e.created_at at time zone 'America/Sao_Paulo')::date as dia,
       count(*) filter (where name = 'page_view') as visitas,
       count(distinct session_id) filter (where name = 'page_view') as sessoes,
       count(*) filter (where name = 'hero_cta_click') as cliques_cta,
       count(*) filter (where name = 'assessment_start') as diagnosticos_iniciados,
       count(*) filter (where name = 'lead_identified') as leads_identificados,
       count(*) filter (where name = 'assessment_completed') as diagnosticos_concluidos,
       count(*) filter (where name = 'contact_requested') as avaliacoes_solicitadas,
       count(*) filter (where name = 'checkout_started') as checkouts,
       count(*) filter (where name = 'purchase_confirmed') as contratos
  from tri.events e group by 1;

create or replace view tri.v_leads_summary as
select l.campaign_id, coalesce(l.channel, 'direto') as canal, l.via_coach, l.profile, l.stage,
       count(*) as leads,
       count(*) filter (where l.registered_without_coach) as inscritos_sem_assessoria,
       count(*) filter (where l.beginner) as iniciantes,
       count(*) filter (where l.experienced) as experientes,
       count(*) filter (where l.stage in ('payment_confirmed','active_student')) as contratos,
       coalesce(sum(l.revenue), 0) as receita
  from tri.leads l group by 1,2,3,4,5;

revoke all on tri.v_funnel_daily, tri.v_leads_summary from anon, authenticated;
grant select on tri.v_funnel_daily, tri.v_leads_summary to service_role;


-- ================================================================ 0026_tri_area
-- 0026 · PRONTA, NÃO APLICADA. Em 20/11/2026 a aplicação no zivjyyapvbbaxkegzqys foi bloqueada pelo modo automático; aplicar com supabase db query --linked -f (em transação) + supabase migration repair 0026 --status applied. Nunca db push.
-- NNNN+1 · BORA Triathlon · Área do atleta (PROPOSTA, NÃO APLICADA). Depende de NNNN_tri_brasilia.sql.
-- Perfil, treinos (manual e Runy), códigos de acesso e benefícios com resgate. Modelo do Ultra Pass (Michelob × SOMMA).
-- Tudo fechado por RLS; só a chave de serviço executa as funções. As funções devolvem JSON em camelCase,
-- no formato que src/lib/area/store-supabase.ts espera.

create table tri.members (
  athlete_id uuid primary key references tri.athletes(id) on delete cascade,
  city text, state text, instagram text,
  prep_start_at date,
  runy_status text not null default 'not_connected' check (runy_status in ('not_connected','pending','connected','error')),
  runy_ref text,
  runy_last_sync_at timestamptz,
  last_login_at timestamptz,
  updated_at timestamptz not null default now()
);

create table tri.auth_codes (
  email_hash text primary key,
  code_hash text not null,
  athlete_id uuid not null references tri.athletes(id) on delete cascade,
  expires_at timestamptz not null,
  attempts int not null default 0
);

create table tri.workouts (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references tri.athletes(id) on delete cascade,
  modality text not null check (modality in ('swim','bike','run','brick','strength')),
  date date not null,
  distance_km numeric(6,2) not null check (distance_km >= 0 and distance_km <= 300),
  duration_min int not null check (duration_min between 1 and 900),
  rpe int check (rpe between 1 and 10),
  note text,
  source text not null default 'manual' check (source in ('manual','runy')),
  external_id text,
  created_at timestamptz not null default now(),
  unique (athlete_id, source, external_id)
);
create index tri_workouts_athlete_date_idx on tri.workouts (athlete_id, date desc);

create table tri.benefits (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  partner text not null,
  category text not null check (category in ('vestuario','equipamentos','bike','lojas','saude','nutricao','provas','outros')),
  description text not null default '',
  how_to_use text not null default '',
  offer_label text not null,
  link text check (link is null or link like 'https://%'),
  code_mode text not null check (code_mode in ('none','shared','unique')),
  shared_code text,
  stock int check (stock is null or stock >= 0),
  limit_per_person int not null default 1 check (limit_per_person between 1 and 50),
  eligibility text not null default 'students' check (eligibility in ('all','students')),
  visible_from timestamptz,
  visible_until timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table tri.benefit_redemptions (
  id uuid primary key default gen_random_uuid(),
  benefit_id uuid not null references tri.benefits(id) on delete cascade,
  athlete_id uuid not null references tri.athletes(id) on delete cascade,
  code text,
  status text not null default 'resgatado' check (status in ('resgatado','utilizado','cancelado')),
  created_at timestamptz not null default now()
);
create index tri_redemptions_benefit_idx on tri.benefit_redemptions (benefit_id, status);
create index tri_redemptions_athlete_idx on tri.benefit_redemptions (athlete_id);

alter table tri.members enable row level security;
alter table tri.auth_codes enable row level security;
alter table tri.workouts enable row level security;
alter table tri.benefits enable row level security;
alter table tri.benefit_redemptions enable row level security;
revoke all on tri.members, tri.auth_codes, tri.workouts, tri.benefits, tri.benefit_redemptions from anon, authenticated;
grant all on tri.members, tri.auth_codes, tri.workouts, tri.benefits, tri.benefit_redemptions to service_role;

-- ── Auxiliares ─────────────────────────────────────────────────────────────
create or replace function tri._lead_of(p_athlete uuid) returns tri.leads
language sql stable as $$ select * from tri.leads where athlete_id = p_athlete order by created_at desc limit 1 $$;

create or replace function tri._is_student(p_athlete uuid) returns boolean
language sql stable as $$ select coalesce((tri._lead_of(p_athlete)).stage in ('payment_confirmed','active_student'), false) $$;

create or replace function tri._workout_json(w tri.workouts) returns jsonb language sql immutable as $$
  select jsonb_build_object('id', w.id, 'athleteId', w.athlete_id, 'modality', w.modality, 'date', w.date,
    'distanceKm', w.distance_km::float8, 'durationMin', w.duration_min, 'rpe', w.rpe, 'note', w.note,
    'source', w.source, 'externalId', w.external_id, 'createdAt', w.created_at)
$$;

create or replace function tri._benefit_json(b tri.benefits, include_code boolean) returns jsonb language sql immutable as $$
  select jsonb_build_object('id', b.id, 'slug', b.slug, 'title', b.title, 'partner', b.partner, 'category', b.category,
    'description', b.description, 'howToUse', b.how_to_use, 'offerLabel', b.offer_label, 'link', b.link,
    'codeMode', b.code_mode, 'stock', b.stock, 'limitPerPerson', b.limit_per_person, 'eligibility', b.eligibility,
    'visibleFrom', b.visible_from, 'visibleUntil', b.visible_until, 'active', b.active, 'example', false, 'createdAt', b.created_at)
    || case when include_code then jsonb_build_object('sharedCode', b.shared_code) else '{}'::jsonb end
$$;

create or replace function tri._redemption_json(r tri.benefit_redemptions) returns jsonb language sql stable as $$
  select jsonb_build_object('id', r.id, 'benefitId', r.benefit_id, 'athleteId', r.athlete_id, 'code', r.code,
    'status', r.status, 'createdAt', r.created_at, 'title', b.title, 'partner', b.partner,
    'howToUse', b.how_to_use, 'link', b.link, 'offerLabel', b.offer_label)
  from tri.benefits b where b.id = r.benefit_id
$$;

-- ── Acesso ─────────────────────────────────────────────────────────────────
create or replace function public.tri_area_find_by_email(p_email text) returns jsonb
language sql stable security definer set search_path = tri, public as $$
  select jsonb_build_object('athleteId', a.id, 'firstName', split_part(a.full_name, ' ', 1), 'email', a.email)
    from tri.athletes a where lower(a.email) = lower(p_email) and exists (select 1 from tri.leads l where l.athlete_id = a.id)
   limit 1
$$;

create or replace function public.tri_area_find_by_lead(p_lead uuid) returns jsonb
language sql stable security definer set search_path = tri, public as $$
  select jsonb_build_object('athleteId', a.id, 'firstName', split_part(a.full_name, ' ', 1), 'email', a.email)
    from tri.leads l join tri.athletes a on a.id = l.athlete_id where l.id = p_lead
$$;

create or replace function public.tri_area_save_code(p_email_hash text, p_code_hash text, p_athlete uuid, p_expires_at timestamptz) returns void
language sql security definer set search_path = tri, public as $$
  delete from tri.auth_codes where expires_at < now();
  insert into tri.auth_codes (email_hash, code_hash, athlete_id, expires_at, attempts)
  values (p_email_hash, p_code_hash, p_athlete, p_expires_at, 0)
  on conflict (email_hash) do update set code_hash = excluded.code_hash, athlete_id = excluded.athlete_id,
    expires_at = excluded.expires_at, attempts = 0;
$$;

create or replace function public.tri_area_consume_code(p_email_hash text, p_code_hash text, p_max_attempts int) returns jsonb
language plpgsql security definer set search_path = tri, public as $$
declare c tri.auth_codes%rowtype;
begin
  select * into c from tri.auth_codes where email_hash = p_email_hash for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'invalid'); end if;
  if c.expires_at < now() then
    delete from tri.auth_codes where email_hash = p_email_hash;
    return jsonb_build_object('ok', false, 'reason', 'expired');
  end if;
  if c.attempts >= p_max_attempts then return jsonb_build_object('ok', false, 'reason', 'attempts'); end if;
  if c.code_hash <> p_code_hash then
    update tri.auth_codes set attempts = attempts + 1 where email_hash = p_email_hash;
    return jsonb_build_object('ok', false, 'reason', case when c.attempts + 1 >= p_max_attempts then 'attempts' else 'invalid' end);
  end if;
  delete from tri.auth_codes where email_hash = p_email_hash;
  insert into tri.members (athlete_id, last_login_at) values (c.athlete_id, now())
  on conflict (athlete_id) do update set last_login_at = now();
  return jsonb_build_object('ok', true, 'athleteId', c.athlete_id);
end $$;

-- ── Perfil ─────────────────────────────────────────────────────────────────
create or replace function public.tri_area_member(p_athlete uuid) returns jsonb
language sql stable security definer set search_path = tri, public as $$
  with a as (select * from tri.athletes where id = p_athlete),
       l as (select * from tri._lead_of(p_athlete)),
       s as (select * from tri.assessments where lead_id = (select id from l) order by completed_at desc nulls last limit 1),
       m as (select * from tri.members where athlete_id = p_athlete),
       mk as (select granted from tri.consents where lead_id = (select id from l) and purpose = 'marketing' order by created_at desc limit 1)
  select case when (select id from l) is null then null else jsonb_build_object(
    'athleteId', a.id, 'leadId', (select id from l), 'firstName', split_part(a.full_name, ' ', 1), 'fullName', a.full_name,
    'email', a.email, 'whatsapp', a.phone,
    'city', coalesce((select city from m), a.city, (select answers->>'city' from s)),
    'state', coalesce((select state from m), a.state, (select answers->>'state' from s)),
    'instagram', (select instagram from m),
    'boraId', case when a.bora_id_match = 'confirmed' then (select '#' || lpad(bora_number::text, 4, '0') from public.leads where id = a.bora_lead_id) end,
    'stage', (select stage from l), 'profile', (select result->>'profile' from s),
    'answers', coalesce((select answers from s), '{}'::jsonb),
    'marketingConsent', coalesce((select granted from mk), false),
    'prepStartAt', (select prep_start_at from m),
    'runy', jsonb_build_object('status', coalesce((select runy_status from m), 'not_connected'), 'athleteRef', (select runy_ref from m), 'lastSyncAt', (select runy_last_sync_at from m)),
    'createdAt', (select created_at from l)) end
  from a
$$;

create or replace function public.tri_area_update_profile(p_athlete uuid, p jsonb) returns void
language plpgsql security definer set search_path = tri, public as $$
declare v_lead uuid := (tri._lead_of(p_athlete)).id; v_prev boolean;
begin
  insert into tri.members (athlete_id, city, state, instagram) values (p_athlete, p->>'city', p->>'state', p->>'instagram')
  on conflict (athlete_id) do update set city = excluded.city, state = excluded.state, instagram = excluded.instagram, updated_at = now();
  select granted into v_prev from tri.consents where lead_id = v_lead and purpose = 'marketing' order by created_at desc limit 1;
  -- consentimento de marketing: nova linha só quando muda (histórico preservado)
  if v_prev is distinct from (p->>'marketingConsent')::boolean then
    insert into tri.consents (lead_id, purpose, granted, version, source)
    values (v_lead, 'marketing', (p->>'marketingConsent')::boolean, 'area-perfil', 'triathlon-brasilia-form');
  end if;
  update tri.assessments set
    answers = answers || jsonb_strip_nulls(jsonb_build_object('contactPeriod', p->>'contactPeriod', 'mode', p->>'mode')),
    updated_at = now()
  where id = (select id from tri.assessments where lead_id = v_lead order by completed_at desc nulls last limit 1);
end $$;

-- ── Treinos ────────────────────────────────────────────────────────────────
create or replace function public.tri_area_workouts(p_athlete uuid) returns jsonb
language sql stable security definer set search_path = tri, public as $$
  select coalesce(jsonb_agg(tri._workout_json(w) order by w.date desc, w.created_at desc), '[]'::jsonb)
    from tri.workouts w where w.athlete_id = p_athlete
$$;

create or replace function public.tri_area_add_workout(p_athlete uuid, p jsonb) returns jsonb
language sql security definer set search_path = tri, public as $$
  insert into tri.workouts (athlete_id, modality, date, distance_km, duration_min, rpe, note)
  values (p_athlete, p->>'modality', (p->>'date')::date, (p->>'distanceKm')::numeric, (p->>'durationMin')::int,
          nullif(p->>'rpe','')::int, p->>'note')
  returning tri._workout_json(workouts)
$$;

create or replace function public.tri_area_delete_workout(p_athlete uuid, p_id uuid) returns boolean
language sql security definer set search_path = tri, public as $$
  with d as (delete from tri.workouts where id = p_id and athlete_id = p_athlete and source = 'manual' returning 1)
  select exists (select 1 from d)
$$;

-- ── Benefícios ─────────────────────────────────────────────────────────────
create or replace function public.tri_area_benefits(p_athlete uuid) returns jsonb
language sql stable security definer set search_path = tri, public as $$
  with vis as (
    select b.*,
      (select count(*) from tri.benefit_redemptions r where r.benefit_id = b.id and r.status <> 'cancelado')::int as total,
      (select count(*) from tri.benefit_redemptions r where r.benefit_id = b.id and r.athlete_id = p_athlete and r.status <> 'cancelado')::int as used
    from tri.benefits b
    where b.active and (b.visible_from is null or b.visible_from <= now()) and (b.visible_until is null or b.visible_until >= now())
  ), v as (
    select vis.*, case when stock is null then null else greatest(stock - total, 0) end as remaining,
      case when eligibility = 'students' and not tri._is_student(p_athlete) then 'students_only'
           when used >= limit_per_person then 'limit'
           when stock is not null and total >= stock then 'sold_out' end as blocked
    from vis
  )
  select jsonb_build_object(
    'benefits', coalesce((select jsonb_agg(tri._benefit_json((select b from tri.benefits b where b.id = v.id), false)
       || jsonb_build_object('remaining', v.remaining, 'used', v.used, 'canRedeem', v.blocked is null, 'blockedReason', v.blocked)
       order by v.created_at desc) from v), '[]'::jsonb),
    'mine', coalesce((select jsonb_agg(tri._redemption_json(r) order by r.created_at desc) from tri.benefit_redemptions r where r.athlete_id = p_athlete), '[]'::jsonb))
$$;

create or replace function public.tri_area_redeem(p_athlete uuid, p_benefit uuid) returns jsonb
language plpgsql security definer set search_path = tri, public as $$
declare b tri.benefits%rowtype; v_total int; v_used int; v_code text; r tri.benefit_redemptions%rowtype;
begin
  -- trava a linha do benefício: resgates simultâneos esperam a vez (estoque e limite sem corrida)
  select * into b from tri.benefits where id = p_benefit for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if not b.active or (b.visible_from is not null and b.visible_from > now()) or (b.visible_until is not null and b.visible_until < now()) then
    return jsonb_build_object('ok', false, 'reason', 'inactive');
  end if;
  if b.eligibility = 'students' and not tri._is_student(p_athlete) then return jsonb_build_object('ok', false, 'reason', 'students_only'); end if;
  select count(*) into v_used from tri.benefit_redemptions where benefit_id = b.id and athlete_id = p_athlete and status <> 'cancelado';
  if v_used >= b.limit_per_person then return jsonb_build_object('ok', false, 'reason', 'limit'); end if;
  select count(*) into v_total from tri.benefit_redemptions where benefit_id = b.id and status <> 'cancelado';
  if b.stock is not null and v_total >= b.stock then return jsonb_build_object('ok', false, 'reason', 'sold_out'); end if;
  v_code := case b.code_mode when 'shared' then b.shared_code
                             when 'unique' then 'BT-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)) end;
  insert into tri.benefit_redemptions (benefit_id, athlete_id, code) values (b.id, p_athlete, v_code) returning * into r;
  return jsonb_build_object('ok', true, 'redemption', tri._redemption_json(r));
end $$;

-- ── Painel ─────────────────────────────────────────────────────────────────
create or replace function public.tri_admin_benefits() returns jsonb
language sql stable security definer set search_path = tri, public as $$
  select coalesce(jsonb_agg(tri._benefit_json(b, true) || jsonb_build_object('redeemed', x.n,
           'remaining', case when b.stock is null then null else greatest(b.stock - x.n, 0) end) order by b.created_at desc), '[]'::jsonb)
  from tri.benefits b
  cross join lateral (select count(*)::int as n from tri.benefit_redemptions r where r.benefit_id = b.id and r.status <> 'cancelado') x
$$;

create or replace function public.tri_admin_save_benefit(p_id uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = tri, public as $$
declare b tri.benefits%rowtype; v_id uuid := coalesce(p_id, gen_random_uuid());
begin
  if p_id is null then
    insert into tri.benefits (id, slug, title, partner, category, description, how_to_use, offer_label, link, code_mode, shared_code,
      stock, limit_per_person, eligibility, visible_from, visible_until, active)
    values (v_id, lower(regexp_replace(p->>'title', '[^a-zA-Z0-9]+', '-', 'g')) || '-' || substr(v_id::text, 1, 6),
      p->>'title', p->>'partner', p->>'category', coalesce(p->>'description',''), coalesce(p->>'howToUse',''), p->>'offerLabel',
      p->>'link', p->>'codeMode', p->>'sharedCode', nullif(p->>'stock','')::int, (p->>'limitPerPerson')::int, p->>'eligibility',
      nullif(p->>'visibleFrom','')::timestamptz, nullif(p->>'visibleUntil','')::timestamptz, (p->>'active')::boolean)
    returning * into b;
  else
    update tri.benefits set title = p->>'title', partner = p->>'partner', category = p->>'category',
      description = coalesce(p->>'description',''), how_to_use = coalesce(p->>'howToUse',''), offer_label = p->>'offerLabel',
      link = p->>'link', code_mode = p->>'codeMode', shared_code = p->>'sharedCode', stock = nullif(p->>'stock','')::int,
      limit_per_person = (p->>'limitPerPerson')::int, eligibility = p->>'eligibility',
      visible_from = nullif(p->>'visibleFrom','')::timestamptz, visible_until = nullif(p->>'visibleUntil','')::timestamptz,
      active = (p->>'active')::boolean
    where id = p_id returning * into b;
    if not found then return null; end if;
  end if;
  return tri._benefit_json(b, true);
end $$;

create or replace function public.tri_admin_redemptions(p_benefit uuid) returns jsonb
language sql stable security definer set search_path = tri, public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'benefitId', r.benefit_id, 'athleteId', r.athlete_id, 'code', r.code,
    'status', r.status, 'createdAt', r.created_at, 'name', a.full_name, 'email', a.email) order by r.created_at desc), '[]'::jsonb)
  from tri.benefit_redemptions r join tri.athletes a on a.id = r.athlete_id where r.benefit_id = p_benefit
$$;

create or replace function public.tri_admin_set_redemption(p_id uuid, p_status text) returns boolean
language sql security definer set search_path = tri, public as $$
  with u as (update tri.benefit_redemptions set status = p_status where id = p_id returning 1) select exists (select 1 from u)
$$;

create or replace function public.tri_admin_set_prep_start(p_athlete uuid, p_date date) returns void
language sql security definer set search_path = tri, public as $$
  insert into tri.members (athlete_id, prep_start_at) values (p_athlete, p_date)
  on conflict (athlete_id) do update set prep_start_at = excluded.prep_start_at, updated_at = now();
$$;

do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and (p.proname like 'tri_area_%' or p.proname like 'tri_admin_%') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;


-- ================================================================ 0027_os_triathlon
-- 0027 · PRONTA, NÃO APLICADA. Em 20/11/2026 a aplicação no zivjyyapvbbaxkegzqys foi bloqueada pelo modo automático; aplicar com supabase db query --linked -f (em transação) + supabase migration repair 0027 --status applied. Nunca db push.
-- NNNN+2 · Módulo Triathlon no BORA OS (PROPOSTA, NÃO APLICADA). Depende de NNNN_tri_brasilia.sql e NNNN_tri_area.sql.
-- Permissões e papel, no mesmo padrão do módulo Loja (0024_loja.sql). O OS lê o schema tri com a chave de serviço:
-- incluir "tri" em Project Settings → API → Exposed schemas (e em supabase/config.toml do OS).

insert into os.permissions (key, module, label, description, sensitive, sort) values
  ('tri.dashboard.read', 'tri', 'Ver painel do Triathlon', 'Visitas, funil do Meu Plano 113, segmentos, canais, área do atleta e benefícios.', false, 600),
  ('tri.leads.read', 'tri', 'Ver atletas do Triathlon', 'Lista e ficha dos atletas da campanha. E-mail e telefone aparecem mascarados.', false, 610),
  ('tri.leads.pii', 'tri', 'Ver contato dos atletas', 'E-mail e telefone completos na lista de atletas do Triathlon.', true, 620)
on conflict (key) do nothing;

insert into os.roles (slug, name, description, is_system)
values ('triathlon', 'Equipe do Triathlon', 'Módulo Triathlon: painel, atletas e área do atleta. Não vê o Builder nem a Loja.', true)
on conflict (slug) do nothing;

insert into os.role_permissions (role_id, permission_key)
select r.id, p.key from os.roles r cross join os.permissions p
where p.module = 'tri' and r.slug in ('owner', 'admin', 'triathlon')
on conflict do nothing;

grant usage on schema tri to service_role;
grant select on all tables in schema tri to service_role;


-- ================================================================ 0028_projetos
-- 0028 · PRONTA, NÃO APLICADA. Em 20/11/2026 a aplicação no zivjyyapvbbaxkegzqys foi bloqueada pelo modo automático; aplicar com supabase db query --linked -f (em transação) + supabase migration repair 0028 --status applied. Nunca db push.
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


-- ================================================================ projetos da BORA (importados do Vault; não duplica)
-- Gerado por scripts/projetos-import.mjs a partir do Vault. Rodar depois da migration do módulo.
insert into projetos.folders (id, name, sort) values ('09fff84b-46f7-4b6d-aeae-2b10d61d2811', 'ADM', 10) on conflict (name) do nothing;
insert into projetos.folders (id, name, sort) values ('62d8ef59-6f93-4271-8ac1-17618b24ea6e', 'Comercial', 20) on conflict (name) do nothing;
insert into projetos.folders (id, name, sort) values ('2737cf93-5b0a-40db-b778-2fd8ab59e22e', 'Marketing', 30) on conflict (name) do nothing;
insert into projetos.folders (id, name, sort) values ('faa30d6f-215d-40ea-a578-3e82376f3c73', 'Tecnologia', 40) on conflict (name) do nothing;
insert into projetos.projects (id, slug, name, folder_id, company, status, summary, objective, where_stopped, next_step, people, links, code_path, vercel_project, site_url, config_schema, metrics, updated_by) values ('c130b4a1-45a4-4c7d-a208-4cec45811f74', 'integracao-somma-bora', 'Integração SOMMA-BORA', (select id from projetos.folders where name = 'ADM'), 'BORA Brasil', 'em_execucao', 'Migrar alunos, professores, planos, cadastro e benefícios da Assessoria SOMMA para a BORA em 2027.', 'Migrar alunos, professores, planos, cadastro e benefícios da Assessoria SOMMA para a BORA em 2027.', 'Migração em andamento. Planos mensais SOMMA migram para a BORA em janeiro de 2027.', 'Definir com o Alex a próxima entrega.', 'Alex Rodrigues · responsável', '[]'::jsonb, 'projetos/bora-experience', null, null, null, null, 'Importação do Vault') on conflict (slug) do nothing;
insert into projetos.projects (id, slug, name, folder_id, company, status, summary, objective, where_stopped, next_step, people, links, code_path, vercel_project, site_url, config_schema, metrics, updated_by) values ('808a9c1d-5a22-471f-b01f-fa3b567b414d', 'bora-corporate-league-e-passport', 'BORA Corporate League e Passport', (select id from projetos.folders where name = 'Comercial'), 'BORA Brasil', 'proposta', 'Propostas de crescimento corporativo, comunidade e experiência nacional.', 'Propostas de crescimento corporativo, comunidade e experiência nacional.', 'Proposta, ainda sem implementação confirmada.', 'Definir com o Alex a próxima entrega.', 'Alex Rodrigues · responsável', '[]'::jsonb, null, null, null, null, null, 'Importação do Vault') on conflict (slug) do nothing;
insert into projetos.projects (id, slug, name, folder_id, company, status, summary, objective, where_stopped, next_step, people, links, code_path, vercel_project, site_url, config_schema, metrics, updated_by) values ('416c6c3d-ce20-4986-90f6-df8fa7cd120d', 'bora-powered-clubs', 'BORA Powered Clubs', (select id from projetos.folders where name = 'Comercial'), 'BORA Brasil', 'em_estruturacao', 'Modelo de integração de running clubs e assessorias à rede nacional.', 'Modelo de integração de running clubs e assessorias à rede nacional.', 'Modelo em estruturação.', 'Definir com o Alex a próxima entrega.', 'Alex Rodrigues · responsável', '[]'::jsonb, null, null, null, null, null, 'Importação do Vault') on conflict (slug) do nothing;
insert into projetos.projects (id, slug, name, folder_id, company, status, summary, objective, where_stopped, next_step, people, links, code_path, vercel_project, site_url, config_schema, metrics, updated_by) values ('a3e9a57e-4050-48a3-bf96-14698e7a50fd', 'bora-x-netshoes', 'BORA × Netshoes', (select id from projetos.folders where name = 'Comercial'), 'BORA Brasil', 'em_estruturacao', 'Apresentação comercial interativa da proposta conceitual NETSHOES RUN THE GAME ("O corre virou jogo." · Play.', 'Apresentação comercial interativa da proposta conceitual NETSHOES RUN THE GAME ("O corre virou jogo." · Play. Run. Unlock.): campanha de corrida gamificada de 21 dias para 2027, com a BORA na concepção, tecnologia, comunidade e operação e a Netshoes como possível patrocinadora principal. A apresentação é um app web com 18 telas em 5 atos, mini game funcional, XP, drops de produto e dashboard com dados fictícios.', '20/11/2026: versão 3, pitch comercial para a Netshoes. O Alex pediu algo mais explicativo, com exemplos, mais curto e direto.

A apresentação caiu de 18 para 10 telas em 4 partes, sem divisórias, e a página ficou com cerca de 12,6 alturas de tela em vez de mais de 30:
1. A proposta: abertura, proposta em 1 minuto, Hoje × Com o desafio.
2. Na prática: como funciona em 4 passos, inscrição com equipe, registrar treino, 21 dias com ranking.
3. Para a Netshoes: marca, venda e mídia, com a jornada do treino à compra; o que vamos medir.
4. Próximos passos: POC de 6 semanas, o que a BORA entrega, o que precisamos da Netshoes e os próximos passos.

Cada tela tem um quadro "Exemplo" com a corredora fictícia Ana. Os números dela saem da regra de pontos; por exemplo, 6 km em 38 min com foto dá 118 pts.

O painel de dados agora abre num botão. Typecheck, lint e build passam. O fluxo E2E completo passou sem erros no console, e as telas foram conferidas em desktop e celular.

O roteiro tela a tela está em projetos/bora-netshoes/PITCH-ROTEIRO.md. A v2 está guardada em .tar.gz.

Publicado em 20/11/2026: https://campanha-netshoes.vercel.app (projeto campanha-netshoes na Vercel, time bora-assessoria). O fluxo completo foi testado no endereço publicado, sem erros. Para publicar de novo: vercel deploy --prod --scope bora-assessoria, rodado da pasta do projeto.

POC refeita em 20/11/2026 (escolha do Alex): 6 semanas, sendo 2 de preparação, os 21 dias do desafio ao vivo com um grupo real da BORA e 1 de relatório. Já está publicada.', 'O Alex abre https://campanha-netshoes.vercel.app e confirma três coisas:
1. o pedido à Netshoes na tela 02/10 (parceira principal + POC de 6 semanas);
2. a lista "Precisamos da Netshoes";
3. se a Ana é um bom fio condutor.

Depois, ajustes finos de texto.', 'Alex Rodrigues · responsável', '[{"label":"Site publicado","url":"https://campanha-netshoes.vercel.app"}]'::jsonb, 'projetos/bora-netshoes', 'campanha-netshoes', 'https://campanha-netshoes.vercel.app', null, null, 'Importação do Vault') on conflict (slug) do nothing;
insert into projetos.projects (id, slug, name, folder_id, company, status, summary, objective, where_stopped, next_step, people, links, code_path, vercel_project, site_url, config_schema, metrics, updated_by) values ('dd9198a9-527e-495a-9032-a8807a30297e', 'e-commerce-bora', 'E-commerce BORA', (select id from projetos.folders where name = 'Comercial'), 'BORA Brasil', 'em_execucao', 'Estoque, redução de rupturas, novas coleções, vestuário casual e crescimento B2C.', 'Estoque, redução de rupturas, novas coleções, vestuário casual e crescimento B2C.', 'Em 19/11/2026 o ARES construiu a BORA Store em BORA-ASSESSORIA/projetos/loja-bora/ (Next.js 16 + three.js + Supabase + Mercado Pago). Rodando localmente em http://localhost:3500, no modo local (sem credenciais, pagamento simulado). Páginas: home com hero 3D, experiência 3D com rolagem, categorias com filtros, produto, página de vendas do Kit letz BORA, sacola (gaveta e página), checkout em uma página, pagamento simulado, obrigado e cinco políticas. Compra de ponta a ponta testada (cupom, desconto Pix, frete grátis, baixa de estoque, link do pedido assinado). SQL do Supabase testado num Postgres embutido. Nada publicado, nenhum banco criado.

Ainda em 19/11: entrou a pré-venda VOLTA 18K · Edição Pampulha em /volta-18k (hero 3D escuro com o circuito de 18K, grade por tamanho, como funciona, FAQ), com as duas peças da coleção que o Alex mandou (renders em Desktop/Coleção Bora Assessoria v1): Camiseta LET', '1. Alex: no Supabase, projeto zivjyyapvbbaxkegzqys → Project Settings → API → Exposed schemas, incluir loja, tri e projetos (o modo automático bloqueia o config push para o ARES).
2. Alex: rodar bash "/Users/alexrodrigues/Projetos/BORA-ASSESSORIA/BORA OS/scripts/aplicar-migrations-2026-11-20.sh" (migração de segurança 20261030122606 + 0025–0028 + projetos do Vault; depois conferir as fotos da LP em cpn.boraassessoria.com).
3. ARES: vercel deploy --prod --scope bora-assessoria na pasta projetos/loja-bora e conferir uma compra gravada em loja.orders.
4. Sessão bora-assessoria-3a: publicar o BORA OS (com LOJA_PUBLIC_URL=https://borausar.vercel.app); ARES confere /loja em os.boraassessoria.com.', 'Alex Rodrigues · responsável', '[{"label":"Site publicado","url":"https://borausar.vercel.app"},{"label":"Local","url":"http://localhost:3500"}]'::jsonb, 'projetos/loja-bora', 'borausar', 'https://borausar.vercel.app', null, 'loja', 'Importação do Vault') on conflict (slug) do nothing;
insert into projetos.projects (id, slug, name, folder_id, company, status, summary, objective, where_stopped, next_step, people, links, code_path, vercel_project, site_url, config_schema, metrics, updated_by) values ('febcc9cf-24f4-4990-a227-b8f79a8e2291', 'expansao-bora-nacional', 'Expansão BORA Nacional', (select id from projetos.folders where name = 'Comercial'), 'BORA Brasil', 'em_execucao', 'Estratégia de crescimento, aquisição de alunos e entrada em novas cidades.', 'Estratégia de crescimento, aquisição de alunos e entrada em novas cidades.', 'Reunião estratégica de 03/11/2026 confirmou trabalhos em aquisição, fluxo por cidade, associação digital, integração de assessorias e vestuário.', 'Preparar o BORA All Hands de 16/11.', 'Alex Rodrigues · responsável', '[{"label":"Site publicado","url":"https://cpn.boraassessoria.com"}]'::jsonb, 'projetos/lp-vamos-em-frente', 'lp-bora-campanha-nacional', 'https://cpn.boraassessoria.com', null, null, 'Importação do Vault') on conflict (slug) do nothing;
insert into projetos.projects (id, slug, name, folder_id, company, status, summary, objective, where_stopped, next_step, people, links, code_path, vercel_project, site_url, config_schema, metrics, updated_by) values ('25743dde-1aef-4984-9193-5ab40f266f33', 'bora-triathlon-70-3-brasilia', 'BORA Triathlon 70.3 Brasília', (select id from projetos.folders where name = 'Marketing'), 'BORA Brasil', 'em_execucao', 'Experiência web de aquisição de atletas do BORA Triathlon Brasília, ligada à preparação para o IRONMAN 70.3 Brasília (18/04/2027) e ao lançamento na Black Friday (27/11/2026), com o diagnóstico "Meu Plano 113" como coração comercial.', 'Experiência web de aquisição de atletas do BORA Triathlon Brasília, ligada à preparação para o IRONMAN 70.3 Brasília (18/04/2027) e ao lançamento na Black Friday (27/11/2026), com o diagnóstico "Meu Plano 113" como coração comercial. Fica no ar depois da Black Friday como captação permanente.', '20/11/2026 15:30: no ar em https://borade70ponto3.vercel.app a versão mobile como app iOS (sem zoom, barra de abas, carrosséis, instalável na Tela de Início) e os planos com valores oficiais (aprovados pelo Alex). Abertura em collab, mapas (aguardando rotas), página da prova, área do atleta. Banco ainda não ligado: diagnóstico e área em "abre em breve"; por isso o pedido de proposta dos planos também leva ao "abre em breve". 52 testes passando.', 'Alex revisar localmente (http://localhost:3520/triathlon/brasilia) a hero em collab com o vídeo e o espaçamento novo, enviar as rotas (natacao/ciclismo/corrida .gpx ou .kml em projetos/bora-triathlon/public/media/rotas) e autorizar o novo deploy. Depois: Ligar o banco: o Alex loga a CLI do Supabase na conta da BORA (ou autoriza aplicar pelo SQL Editor) para aplicar, pelo BORA OS, NNNN_tri_brasilia.sql, NNNN_tri_area.sql e NNNN_os_triathlon.sql com os próximos números livres; expor o schema tri; cadastrar SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no projeto borade70ponto3 e redeployar (vercel deploy --prod --scope bora-assessoria na pasta do projeto).', 'Gabriel de Lima · treinador de triathlon BORA Brasília · Lucas Resende · coordenação técnica · Alex Rodrigues · growth', '[{"label":"Site publicado","url":"https://borade70ponto3.vercel.app"}]'::jsonb, 'projetos/bora-triathlon', 'borade70ponto3', 'https://borade70ponto3.vercel.app', 'bora-triathlon', 'triathlon', 'Importação do Vault') on conflict (slug) do nothing;
insert into projetos.projects (id, slug, name, folder_id, company, status, summary, objective, where_stopped, next_step, people, links, code_path, vercel_project, site_url, config_schema, metrics, updated_by) values ('c3149eed-fb1b-4459-9276-7221d11e65b6', 'bora-digital-membership', 'BORA Digital Membership', (select id from projetos.folders where name = 'Tecnologia'), 'BORA Brasil', 'em_estruturacao', 'Identidade digital de associados, benefícios nacionais e acesso a pontos de apoio.', 'Identidade digital de associados, benefícios nacionais e acesso a pontos de apoio.', 'Tema confirmado na reunião estratégica de 03/11/2026.', 'Definir com o Alex a próxima entrega.', 'Alex Rodrigues · responsável', '[]'::jsonb, null, null, null, null, null, 'Importação do Vault') on conflict (slug) do nothing;
insert into projetos.projects (id, slug, name, folder_id, company, status, summary, objective, where_stopped, next_step, people, links, code_path, vercel_project, site_url, config_schema, metrics, updated_by) values ('f35ca179-0020-4eba-a50c-9de62e20e028', 'bora-expansion-os', 'BORA Expansion OS', (select id from projetos.folders where name = 'Tecnologia'), 'BORA Brasil', 'proposta', 'Plataforma e processos de integração, acompanhamento e crescimento das unidades.', 'Plataforma e processos de integração, acompanhamento e crescimento das unidades.', 'Proposta em estruturação.', 'Definir com o Alex a próxima entrega.', 'Alex Rodrigues · responsável', '[]'::jsonb, null, null, null, null, null, 'Importação do Vault') on conflict (slug) do nothing;
insert into projetos.projects (id, slug, name, folder_id, company, status, summary, objective, where_stopped, next_step, people, links, code_path, vercel_project, site_url, config_schema, metrics, updated_by) values ('11de819d-d11a-46d0-8be1-9af258227635', 'projetos-bora', 'Projetos Bora', (select id from projetos.folders where name = 'Tecnologia'), 'BORA Brasil', 'em_execucao', 'Módulo do BORA OS para gerir todos os projetos da BORA num lugar só: pastas por área, ficha de cada projeto (onde parou, próximo passo, pendências, decisões, marcos), configurações dos sites (preços, oferta, cupom, links), números e…', 'Módulo do BORA OS para gerir todos os projetos da BORA num lugar só: pastas por área, ficha de cada projeto (onde parou, próximo passo, pendências, decisões, marcos), configurações dos sites (preços, oferta, cupom, links), números e publicações na Vercel.', '20/11/2026 07:45: módulo pronto e testado em modo local no BORA OS (lista de pastas e projetos, ficha com quatro abas, configurações do site do Triathlon com versão e histórico, números do Triathlon e da Loja, deploys e variáveis da Vercel). 10 projetos da BORA importados do Vault. O site do Triathlon passou a ler comercial, links e treinador do OS, com o código como reserva. Nada aplicado no banco nem publicado.', '1) Alex inclui loja, tri e projetos em Project Settings → API → Exposed schemas (zivjyyapvbbaxkegzqys). 2) Alex roda no terminal bash "/Users/alexrodrigues/Projetos/BORA-ASSESSORIA/BORA OS/scripts/aplicar-migrations-2026-11-20.sh" (segurança de 05/11 + 0025–0028 + projetos do Vault), porque o modo automático bloqueou o ARES. 3) ARES cadastra na Vercel TRI_REVALIDATE_SECRET (bora-os e borade70ponto3), TRI_PUBLIC_URL e LOJA_PUBLIC_URL (bora-os), SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY e BORA_OS_ADAPTER=none (borade70ponto3), publica o bora-os da pasta e confere /projetos e /loja com a sessão da Loja.', 'Alex Rodrigues · decide e usa · ARES · constrói', '[{"label":"OS no ar","url":"https://id.boraassessoria.com"}]'::jsonb, null, null, null, null, null, 'Importação do Vault') on conflict (slug) do nothing;
insert into projetos.projects (id, slug, name, folder_id, company, status, summary, objective, where_stopped, next_step, people, links, code_path, vercel_project, site_url, config_schema, metrics, updated_by) values ('0731d666-943b-4dad-8bb0-ca821be9a554', 'runz', 'RUNZ', (select id from projetos.folders where name = 'Tecnologia'), 'BORA Brasil', 'em_validacao', 'Produto digital de corrida por assinatura.', 'Produto digital de corrida por assinatura. Meta discutida: 10 mil assinaturas em seis meses, com distribuição por comunidades, eventos, canais digitais e parcerias.', 'Fase de validação de MVP, modelo de assinatura e aquisição.', 'Definir com o Alex a próxima entrega.', 'Alex Rodrigues · responsável', '[]'::jsonb, null, null, null, null, null, 'Importação do Vault') on conflict (slug) do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '7305b948-11e8-45d3-b787-9e935bb04c49', id, 'pendencia', 'Prazo: janeiro de 2027', null, null, '2026-11-20', false from projetos.projects where slug = 'integracao-somma-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'c20a4974-935a-43bb-b8de-b57d7b84dddc', id, 'marco', 'Projeto cadastrado no Vault.', null, null, '2026-11-11', true from projetos.projects where slug = 'integracao-somma-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '8c725fea-6633-4552-b8c9-311c42e20e4d', id, 'pendencia', 'Nenhuma registrada.', null, null, '2026-11-20', false from projetos.projects where slug = 'bora-corporate-league-e-passport' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'cc157b91-eb2a-45cb-a437-c1a97b513c97', id, 'marco', 'Projeto cadastrado no Vault.', null, null, '2026-11-11', true from projetos.projects where slug = 'bora-corporate-league-e-passport' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'f1cad981-49c8-4e59-9c9a-9a622a391afb', id, 'pendencia', 'Nenhuma registrada.', null, null, '2026-11-20', false from projetos.projects where slug = 'bora-powered-clubs' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '6ef07ace-021f-44e0-a04d-5dec0d70afe9', id, 'marco', 'Projeto cadastrado no Vault.', null, null, '2026-11-11', true from projetos.projects where slug = 'bora-powered-clubs' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'f28ded03-a218-4bd0-8705-aae6eaf8d915', id, 'pendencia', 'Revisão do Alex no pitch v3 (10 telas).', null, null, '2026-11-20', false from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '0679252c-209a-4d6c-867f-2513bf71ad2a', id, 'pendencia', 'Confirmar o que pedimos à Netshoes (tela 02 e tela 10).', null, null, '2026-11-20', false from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '902c6ba5-5989-4a2a-a9c6-b49d4a69c60e', id, 'pendencia', 'Confirmar o nome da campanha (Netshoes Run Challenge) e a regra de pontos (10/km, 1/min, +20 com foto, teto de 250).', null, null, '2026-11-20', false from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '4b4458d4-35a1-40a1-8ed6-5e43e6971ef3', id, 'pendencia', 'Indicadores reais de mercado para os espaços da tela 02 (hoje mostram "a confirmar · fonte").', null, null, '2026-11-20', false from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'ebe41bd9-9058-4537-87f5-defe95772160', id, 'pendencia', 'Proposta financeira: src/data/business.ts (financialProposal = null mostra "A definir após Discovery").', null, null, '2026-11-20', false from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '4d0d270f-0985-4ee3-aba6-6f033382cde1', id, 'pendencia', 'Confirmar o direito de uso das fotos da BORA nesta proposta (são do acervo próprio, sem marcas de terceiros).', null, null, '2026-11-20', false from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '26cc5c46-0474-4df7-a38b-c583e77b545d', id, 'pendencia', 'Publicado sem Git: se quiser histórico de versões, criar um repositório e conectar à Vercel.', null, null, '2026-11-20', false from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '77c511b5-ea7a-4c5e-af35-3b898ae543cf', id, 'marco', 'Projeto criado e apresentação funcional entregue localmente', null, null, '2026-11-19', true from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'aba7828d-d6a2-4e0c-ad3c-c32efc64d7fe', id, 'marco', 'v2 "desafio" (estilo GymRats, escuro sóbrio, Registrar treino) entregue localmente', null, null, '2026-11-19', true from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '312cc8b8-cb30-4008-8e49-a468d69083d8', id, 'marco', 'v3 pitch de 10 telas com exemplos da Ana entregue localmente', null, null, '2026-11-20', true from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'f3799997-4473-459f-9756-58fc6014804c', id, 'marco', 'Publicado em https://campanha-netshoes.vercel.app', null, null, '2026-11-20', true from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '41eea8cc-fea0-4774-9fb8-f98508a5dd6b', id, 'decisao', 'Código em BORA-ASSESSORIA/projetos/bora-netshoes, app Next.js separado', 'Pedido do Alex: pasta própria dentro do projeto BORA; segue o padrão projetos/<nome>/', 'Alex / ARES', '2026-11-19', true from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '8eae2e9c-1269-42e7-8fc8-28a0ba8b9ac8', id, 'decisao', 'Logo da Netshoes = arquivo roxo logo-netshoes-roxa.webp (roxo #7F00FF), copiado para o projeto', 'O Alex indicou o logo roxo; arquivo local evita depender de link externo na reunião', 'Alex', '2026-11-19', true from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '117c0b9d-ec49-4d55-9ad2-62ac0f5715f7', id, 'decisao', 'Marcas e produtos de fabricantes são fictícios (VELOX, STRIDA, NUVO, KORA, PULSE LAB), desenhados em vetor', 'Não afirmar participação de marcas reais sem aprovação e não depender de fotos de terceiros', 'ARES', '2026-11-19', true from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '45811fa6-34e5-4843-bd8d-16e87271fc32', id, 'decisao', 'Fotos reais da BORA (comunidade e provas), sem as que mostram marca de terceiros', 'Imagem própria da BORA, sem risco de direito de uso de outras marcas', 'ARES', '2026-11-19', true from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'f1f43d85-de98-4d8a-9502-ecfd39204bc5', id, 'decisao', 'Sem backend: estado da demonstração só no navegador (localStorage)', 'Briefing pede funcionar sem serviços externos e sem coletar dados pessoais', 'Briefing', '2026-11-19', true from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '77ef9751-68ab-4d98-98ec-7c99fa433fd2', id, 'decisao', 'Versão 2: de "jogo" para "desafio", no estilo GymRats. A campanha vira Netshoes Run Challenge, com a assinatura "Toda corrida conta."', 'O Alex achou a v1 juvenil e pediu algo mais profissional, com foco em desafio', 'Alex', '2026-11-19', true from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'a6735b10-ec24-4e45-adc0-57db76a5de3a', id, 'decisao', 'Tela 08: o minigame Sneaker Rush sai e entra Registrar treino (check-in com km, tempo e foto opcional); regra de pontos de 10/km, 1/min, +20 com foto, teto de 250', 'Escolha do Alex: o check-in é a mecânica central de um app de desafio; o teto premia constância, não só volume', 'Alex / ARES', '2026-11-19', true from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'c9e45697-f4d1-4dfc-b312-72470efeac70', id, 'decisao', 'Visual escuro sóbrio: grafite, Inter em todos os textos, roxo da Netshoes como único destaque; sem neon, HUD, scanlines ou glow', 'Escolha do Alex entre escuro sóbrio e claro editorial', 'Alex', '2026-11-19', true from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '2fcea964-2c4d-47ef-ab38-5efeb2efe39f', id, 'decisao', 'Vocabulário: XP → pontos, ROOKIE→LEGEND → faixas Base→Elite, missões → metas, drop → meta coletiva, equipes Pace/Distância/Coletivo/Rotas', 'Tirar o tom de videogame e falar como clube de corrida e relatório', 'ARES', '2026-11-19', true from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'cc8740ce-e60d-4a1e-a895-47b3f3cc2ed1', id, 'decisao', 'A v1 ficou guardada em projetos/bora-netshoes-v1-gamer-2026-11-19.tar.gz', 'Poder voltar ou comparar', 'ARES', '2026-11-19', true from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '40360331-b5aa-4c4d-ab32-da56e6d54b45', id, 'decisao', 'Versão 3: o material é tratado como pitch comercial para a Netshoes. Cai de 18 para 10 telas em 4 partes (A proposta, Na prática, Para a Netshoes, Próximos passos) e as divisórias entre atos saem', 'O Alex pediu algo mais explicativo, com exemplos, mais curto e direto sobre o que queremos fazer, e disse que é um pitch para a Netshoes', 'Alex', '2026-11-20', true from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '1f609b34-b2f8-4b75-87fa-b7c27205a15f', id, 'decisao', 'Personagem fictícia Ana como fio condutor, com um quadro "Exemplo" por tela; os números dela saem da mesma regra de pontos do desafio', 'Exemplos concretos explicam mais rápido do que conceitos; ficam coerentes se a regra mudar', 'ARES', '2026-11-20', true from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '93363d73-92e8-4ab9-ba81-7b931b04cb67', id, 'decisao', 'Tela 02 "A proposta em 1 minuto" diz o quê, para quem, como, o que a Netshoes ganha e o que pedimos (parceira principal + POC de 6 semanas)', 'O executivo precisa entender a proposta e o pedido logo no começo', 'ARES (a confirmar com o Alex)', '2026-11-20', true from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '7793e5bc-e2d9-4bfd-9a03-c477ac51b4ac', id, 'decisao', 'Recompensa coletiva sem promessa de desconto ("formato a negociar") e painel de dados fechado num botão', 'Briefing proíbe prometer desconto; o painel é detalhe e alongava o pitch', 'ARES', '2026-11-20', true from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '4205d7e7-deb0-45b1-8186-ba1a9f3b2c8e', id, 'decisao', 'v2 (18 telas) guardada em projetos/bora-netshoes-v2-desafio-18telas-2026-11-20.tar.gz', 'Poder voltar ou comparar', 'ARES', '2026-11-20', true from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '2844de4b-0e10-4de7-acf1-e9566a272cf3', id, 'decisao', 'Publicado na Vercel: projeto campanha-netshoes (time bora-assessoria), endereço https://campanha-netshoes.vercel.app, deploy direto da pasta (sem Git)', 'Pedido do Alex, com o nome do projeto escolhido por ele', 'Alex', '2026-11-20', true from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '5c41f195-a2cd-4814-b745-9cd79c34a1ef', id, 'decisao', 'POC continua com 6 semanas, mas agora inclui o desafio real: semanas 1-2 de preparação (KPIs, produto enxuto a partir da demonstração, grupo da BORA), semanas 3-5 com os 21 dias ao vivo e semana 6 de relatório. O Piloto vira a 2ª edição, maior, com marcas parceiras', 'A versão anterior só construía o produto e não gerava resultado para a Netshoes; prazo curto vende melhor que 3 meses. Escolha do Alex', 'Alex', '2026-11-20', true from projetos.projects where slug = 'bora-x-netshoes' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '33d495d7-4c60-4f2b-8de4-6440832fffee', id, 'pendencia', 'Google Maps: ao publicar, liberar o domínio da loja nas restrições da chave (a mesma do BORA OS) no Google Cloud e cadastrar NEXT_PUBLIC_GOOGLE_MAPS_API_KEY na Vercel da loja.', null, null, '2026-11-20', false from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'ede87dfd-47ad-4a2e-958d-338890995eb0', id, 'pendencia', 'CMS no BORA OS: registrar o site bora-store no Builder (campos de lib/cms-schema.ts). O módulo Loja já existe (sem commit; as alterações antigas de outra sessão no OS continuam intocadas).', null, null, '2026-11-20', false from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '0a7bcdc7-33d2-4dd4-a66d-8e680917ba86', id, 'pendencia', 'Balcão: troca de tamanho na hora ainda é por nota + ajuste de estoque; dá para virar um botão "Trocar tamanho".', null, null, '2026-11-20', false from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '1ac41cb3-a712-4be5-a278-6d843e4d0f0b', id, 'pendencia', 'E-mail de confirmação com o ID e o QR (a loja ainda não envia e-mail).', null, null, '2026-11-20', false from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '3e2fabd0-3849-46b3-8011-dfc9a4e1a53d', id, 'pendencia', 'Data da prova (retirada) e fim da pré-venda: lib/presale.ts ou, depois, no OS.', null, null, '2026-11-20', false from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '9cc0e1a5-1604-44fc-ab6e-b079da753420', id, 'pendencia', 'Pré-venda: data de envio do lote e data de encerramento (em lib/presale.ts; sem elas a página não promete data nem mostra contagem).', null, null, '2026-11-20', false from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'a1879ee6-6997-450b-8ccc-1221833f7e1d', id, 'pendencia', 'Pré-venda: confirmar o nome (sugestão do ARES: VOLTA 18K, para não parecer produto oficial da prova) e os preços (R$ 129 camiseta, R$ 119 cropped, provisórios).', null, null, '2026-11-20', false from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'a6622f16-28f9-4fef-87ca-9287aae8df92', id, 'pendencia', 'Ícone da sacola: confirmar se fica nas cores da marca ou nas cores originais (verde-escuro e amarelo).', null, null, '2026-11-20', false from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'aab4d2c1-8a46-4150-9b64-55faf601dbd2', id, 'pendencia', 'Preços, estoques, medidas e tabela de frete são provisórios (lib/catalog-seed.ts, lib/shipping.ts).', null, null, '2026-11-20', false from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '359740a6-f9dd-40a5-9e84-548fef631317', id, 'pendencia', 'Dados da empresa preenchidos em 20/11 (Bora Assessoria LTDA, CNPJ 54.366.041/0001-25, comercial@boraassessoria.com, WhatsApp (31) 98413-3066, @bora.assessoria). Falta confirmar o endereço (Av. Luiz Paulo Franco, 500, usado nos termos) e o horário de atendimento (seg. a sex., 9h às 18h, usado nas políticas).', null, null, '2026-11-20', false from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '5c51fcbf-4643-4456-8f07-16822d532d56', id, 'pendencia', 'Políticas (lib/policies.tsx) são minutas: revisão jurídica.', null, null, '2026-11-20', false from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '1003c5db-20a2-4ba2-b4d7-ef9046e9a8ff', id, 'pendencia', 'Confirmar se o contrato com a adidas permite vender vestuário próprio.', null, null, '2026-11-20', false from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '43ad514a-1376-4f17-ae22-a970a31a6da1', id, 'pendencia', 'CLI do Supabase está logada na conta do SOMMA: trocar para a conta da BORA antes de criar o banco.', null, null, '2026-11-20', false from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '59a07988-e679-4596-b648-4a40068d0a1f', id, 'pendencia', 'Entrega Adidas: 15/11/2026 · Growth B2C formal: janeiro de 2027.', null, null, '2026-11-20', false from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'a7807b79-3f9c-4ed3-b750-d86d7e48a29c', id, 'marco', 'Projeto cadastrado no Vault.', null, null, '2026-11-11', true from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '0056ca0a-ea3d-4bdd-a1c9-d749a466f0c5', id, 'marco', 'BORA Store construída e testada localmente (ARES).', null, null, '2026-11-19', true from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '983260f4-8335-48eb-8c4c-dfd2f6725b26', id, 'marco', 'Módulo Loja no BORA OS (pedidos, pagamentos, retirada, estoque, cupons) pronto e testado localmente (ARES).', null, null, '2026-11-19', true from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '2ce65b02-a9f7-451f-b022-c519d3229639', id, 'decisao', 'Loja própria em Next.js + Supabase (schema loja), no padrão da LP', 'Mesma stack, fonte e assets da LP; schema isolado permite usar banco novo ou o da LP sem misturar tabelas', 'ARES', '2026-11-19', true from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'c472c53f-f2b3-4e21-8212-37ecd9de17c8', id, 'decisao', 'Mercado Pago Checkout Pro como meio de pagamento, com modo simulado sem token', 'Pix, cartão e boleto num só contrato no Brasil; a BORA não toca dados de cartão', 'ARES (confirmar com Alex)', '2026-11-19', true from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '99702bf3-947f-4662-870a-5a3053416c64', id, 'decisao', 'Estoque reservado no checkout e devolvido se o pagamento não vier (Pix/cartão 60 min, boleto 72 h)', 'Evita vender peça que não existe e não prende estoque de quem desistiu', 'ARES', '2026-11-19', true from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '376f78c5-e691-4c5b-8a52-c8727040529a', id, 'decisao', 'Página branca, preto na tipografia e verde como sinal; 3D em fundo claro', 'Segue a direção visual pedida para a LP', 'ARES', '2026-11-19', true from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '7fe0dcdb-a895-4262-8072-aac9617ef87d', id, 'decisao', 'Pré-venda com o nome VOLTA 18K · Edição Pampulha, com aviso de que não é produto oficial', 'O nome completo da prova é de terceiros; usar na peça pode parecer oficial ou gerar problema de marca', 'ARES (sugestão; Alex decide)', '2026-11-19', true from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '2119fe89-380e-4b28-9d91-9571c19f96d0', id, 'decisao', 'Retirada grátis em BH na pré-venda (CEP de MG)', 'Público da prova é de BH; tira o frete do caminho da compra', 'ARES', '2026-11-19', true from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'f0173ce2-c46f-48b8-acbb-891d230cdf36', id, 'decisao', 'Ícone da sacola: mochila enviada pelo Alex, recolorida em preto e verde neon', 'Manter o verde como único sinal da marca', 'ARES (confirmar com Alex)', '2026-11-19', true from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '3fb3e7f9-2dd6-4dfa-a559-9df5f6c1ad0d', id, 'decisao', 'Só retirada no evento, sem envio; só Pix e cartão (Visa, Mastercard, Amex, Elo)', 'Pedido do Alex: venda e entrega no local do evento; bandeiras enviadas por ele', 'Alex', '2026-11-19', true from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'cc20d947-b1b6-4d7a-bd11-d4f4138ee7f9', id, 'decisao', 'Produtos fora da coleção ficam ocultos (draft), não apagados', 'Voltam com uma linha, se a BORA quiser vender de novo', 'ARES', '2026-11-19', true from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '1545f28c-7d8e-4e69-b971-e5b09213f197', id, 'decisao', 'CMS da pré-venda pelo Builder que já existe no BORA OS (site bora-store), não um CMS novo', 'Mesmo contrato da LP (getText, cache por etiqueta, revalidação assinada); time edita num lugar só', 'ARES (confirmar com Alex)', '2026-11-19', true from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '19e1ced2-b5df-47e5-a136-98e3b30e71ca', id, 'decisao', 'Painel da loja como módulo /loja do BORA OS, no mesmo banco (schema loja), migration 0024 no OS', 'Pedido do Alex; o OS já tem login com 2º fator, papéis, auditoria e leitor de QR; o OS é o dono das migrations do banco', 'Alex (pedido) / ARES', '2026-11-19', true from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'bf4c0e5c-ee23-4099-ac01-f7f85c97fea2', id, 'decisao', 'ID do pedido BR- + 6 caracteres sem 0/O/1/I, gerado no banco', 'Fácil de ditar e digitar no balcão; não é segredo (o link do passe tem token assinado)', 'ARES', '2026-11-19', true from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '81899f15-3df7-420b-a2ea-010e0032a374', id, 'decisao', 'Retirada = status delivered; histórico em loja.order_events', 'Reaproveita o status que já existia; cada ação fica com quem e quando', 'ARES', '2026-11-19', true from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'b566a60e-6cb9-46b4-808e-97025573841c', id, 'decisao', 'CPF/e-mail/telefone mascarados no OS; revelar exige loja.orders.pii e vai para a auditoria; busca por CPF só com os 11 dígitos', 'Mesmo cuidado do Builder com dados pessoais; o balcão precisa achar pelo documento sem ver o CPF inteiro', 'ARES', '2026-11-19', true from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '7b1b0bea-028f-4979-af33-d68bab8f24f9', id, 'decisao', 'Baixa manual, cancelamento, reembolso, preço e exportação pedem o código do autenticador', 'São ações de dinheiro ou de dados pessoais', 'ARES', '2026-11-19', true from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'aaac6033-e9a3-49da-86b0-14e10857fd90', id, 'decisao', 'Retirada por terceiro indicada no checkout (nome, CPF e celular); CPF de quem retira não pode ser o do comprador; troca depois só falando com a loja', 'Pedido do Alex; no balcão a equipe confere o documento de quem foi indicado', 'Alex (pedido) / ARES', '2026-11-20', true from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '5bd1ee2d-e8c5-41bd-8fe4-ea342f16a00f', id, 'decisao', 'Trocar a vitrine por demonstração com compra simulada no link de produção', 'Pedido do Alex; serve para apresentar a jornada inteira; faixa avisa que nada é cobrado', 'Alex', '2026-11-20', true from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'c2bcc5ba-9b50-4767-bd96-331b260cfb3e', id, 'decisao', 'Publicar como vitrine (compra fechada, WhatsApp) no projeto Vercel borausar até ligar Supabase e Mercado Pago', 'Escolha do Alex; sem banco a Vercel não grava pedidos e sem Mercado Pago o pagamento seria de mentira', 'Alex', '2026-11-20', true from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '444774c5-8fdc-4932-bc16-93b8a1b51eb5', id, 'decisao', 'Não usar código da Shopify; aproveitar os padrões (coleção, produto, gaveta, checkout em etapas, obrigado, políticas)', 'O GitHub da Shopify traz ferramentas para lojas Shopify (Hydrogen, Liquid, CLI) ou libs soltas; nada disso roda sem a plataforma deles', 'ARES', '2026-11-19', true from projetos.projects where slug = 'e-commerce-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '08a641bf-1a9a-42cf-8ba0-a409b1bef5b4', id, 'pendencia', 'Reunião geral: 16/11/2026', null, null, '2026-11-20', false from projetos.projects where slug = 'expansao-bora-nacional' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '74572394-07ee-49f3-87ba-cc47b1c4f02a', id, 'marco', 'Projeto cadastrado no Vault.', null, null, '2026-11-11', true from projetos.projects where slug = 'expansao-bora-nacional' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'fe3b6189-b349-4b04-bb59-e2ccd8a0785d', id, 'pendencia', 'Hero "BORA × IRONMAN 70.3" sugere parceria oficial: confirmar autorização de uso da marca e do teaser antes de publicar.', null, null, '2026-11-20', false from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '564d34b8-3855-4d74-b14a-c571cd76cdc3', id, 'pendencia', 'Teaser só existe em 640×360: pedir versão 1080p para a hero.', null, null, '2026-11-20', false from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'c31dcce8-3044-400c-998e-3bda2f0cb10f', id, 'pendencia', 'Google Maps: liberar borade70ponto3.vercel.app (e o domínio final) nas restrições da chave.', null, null, '2026-11-20', false from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '982b2ce5-542a-496c-bd9d-70d1e1c3b7f0', id, 'pendencia', 'Logo IRONMAN em uso informativo com aviso de marca: confirmar com o jurídico (o briefing pedia não sugerir parceria).', null, null, '2026-11-20', false from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '27a796de-2dec-4f5a-b79b-5ee7df0f1bac', id, 'pendencia', 'Programação 2027 da prova ainda não publicada (a da página é da edição 2026, marcada como referência).', null, null, '2026-11-20', false from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'd3b96db1-65e1-42c5-846b-83ad2bdf8782', id, 'pendencia', 'BORA OS: módulo Triathlon só local; o OS tem 41 alterações sem commit de outras sessões, publicar junto com elas.', null, null, '2026-11-20', false from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'd356f172-7453-4731-ba55-47916d5f511e', id, 'pendencia', 'Comercial: (preços e benefícios aprovados em 20/11) desconto e prazo da Black Friday, regra do Pix, código e regras do cupom do Gabriel (soma ou não com a Black Friday).', null, null, '2026-11-20', false from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '55eda175-532b-4799-a10c-989c1c2c0c6e', id, 'pendencia', 'Gabriel: foto oficial 4:5, vídeo de apresentação, confirmar bio ("7 provas 70.3").', null, null, '2026-11-20', false from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '681604d4-dc47-4a23-a96f-875c59328c1e', id, 'pendencia', 'Mídia: vídeo do hero e fotos de natação, ciclismo e corrida de triathlon em Brasília; direito de uso das 4 fotos da comunidade.', null, null, '2026-11-20', false from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '50228c14-b757-4ad0-b7a4-e46698912003', id, 'pendencia', 'Jurídico: aviso de privacidade e termos desta campanha.', null, null, '2026-11-20', false from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '7f0d6239-2053-4268-821a-7c34b30b5f53', id, 'pendencia', 'Técnico: aplicar NNNN_tri_brasilia.sql pelo BORA OS com o próximo número livre (0024 é da Loja), variáveis na Vercel (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TRI_SESSION_SECRET, NEXT_PUBLIC_SITE_URL), domínio, provedor de pagamento e webhook, WhatsApp da equipe, IDs GA4/Meta.', null, null, '2026-11-20', false from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'e60cf007-08bd-4f1f-9839-6b3b1d81cfa5', id, 'pendencia', 'Configuração gerida pelo BORA OS (módulo Projetos Bora): o site já lê comercial, links e treinador do OS (local testado); em produção precisa de SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY e TRI_REVALIDATE_SECRET no borade70ponto3 e da migration NNNN_projetos.sql aplicada.', null, null, '2026-11-20', false from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '4b82f887-94ab-44f9-a453-ec9ca63e7eb3', id, 'pendencia', 'Licença web da fonte Altone (pendência antiga da marca).', null, null, '2026-11-20', false from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'e6db0ab0-75be-44ee-ae13-aa9ba02a0568', id, 'pendencia', 'Área do atleta: API do Runy (documentação, autenticação, identificação do atleta), parceiros reais e condições dos benefícios (hoje são exemplos fictícios), Resend com remetente da BORA, senha do painel em produção, aplicar NNNN_tri_area.sql.', null, null, '2026-11-20', false from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '8b0668de-2e63-424e-acf7-1ccccac2a765', id, 'marco', 'auditoria e decisão de arquitetura', null, null, '2026-11-19', true from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'd5bdceec-d783-48ad-a779-d6aba3ada770', id, 'marco', 'experiência completa local, 34 testes passando', null, null, '2026-11-20', true from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '4841cbaa-5ee1-4ba3-8cc8-9f25e7f0c30d', id, 'marco', 'área do atleta (perfil, progresso, benefícios, painel), 49 testes passando', null, null, '2026-11-20', true from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'df9b2542-3b83-4f8f-baa6-dc92d4308c13', id, 'marco', 'deploy em borade70ponto3.vercel.app (sem banco), página da prova, módulo no BORA OS local', null, null, '2026-11-20', true from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '67da81f7-0764-4662-836d-505e38ddfe92', id, 'marco', 'site lê a configuração do BORA OS (Projetos Bora), com o código como reserva; não publicado', null, null, '2026-11-20', true from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '1346087a-07af-4bd3-bff1-ab67688b6b1a', id, 'decisao', 'Projeto novo em projetos/bora-triathlon, fora da LP da campanha nacional', 'A LP está em produção com git e outra sessão publica por ela; a experiência tem outro público e outro funil', 'ARES', '2026-11-19', true from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '766043c1-d5f5-4dc4-afc0-f95c0b8365ae', id, 'decisao', 'Gravação via adaptador tipado do BORA OS + migration proposta no schema tri do mesmo banco (não aplicada)', 'A API do OS só lê; a tabela leads exige CEP e cidade da campanha; o OS é dono das migrations', 'ARES', '2026-11-19', true from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '0fc3011d-9a69-41f8-872d-062e01f453ab', id, 'decisao', 'Verde #CEFF00 (manual) no lugar do #C8FF00 do briefing; fundo escuro', 'O briefing manda priorizar os tokens oficiais e pede paleta escura', 'ARES', '2026-11-19', true from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '8ac04a4b-418b-4256-a1bd-5f33d6c40bfe', id, 'decisao', 'Preços da tabela de referência só como rascunho fora de produção; página pública pede proposta', 'O briefing diz que os valores não estão confirmados para o 70.3', 'ARES', '2026-11-19', true from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'b2959f8c-182b-4ab6-9f4f-5c7ba997ae10', id, 'decisao', 'BORA ID confirmado só quando e-mail E telefone batem no mesmo cadastro; um só = "possível", sem revelar ao visitante', 'Evita expor quem tem cadastro na BORA a partir de um e-mail', 'ARES', '2026-11-19', true from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'a2ffce64-0a91-472f-bc15-948d84311b08', id, 'decisao', 'Capacidade de 50 atletas do Gabriel e "Crazy do Cerrado" ficam só internos (atribuição)', 'Briefing proíbe escassez inventada e menção negativa a outras equipes', 'ARES', '2026-11-19', true from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '5683893e-828f-490d-a089-33eb43451ed3', id, 'decisao', 'Migration renomeada para NNNN_tri_brasilia.sql', 'A 0024 já foi usada pela BORA Store no BORA OS', 'ARES', '2026-11-20', true from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '2d55f97d-2f44-4a88-8515-40779f45be23', id, 'decisao', 'Área do atleta no modelo do Ultra Pass: código no e-mail, benefícios com estoque, limite, código e janela; painel próprio', 'O Alex pediu como referência o michelob/meu-perfil da SOMMA', 'Alex / ARES', '2026-11-20', true from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'b6c81af8-7a75-41f6-ba63-617b8a905c0d', id, 'decisao', 'Treinos registrados à mão enquanto o Runy não tem API; mesma tabela recebe os do Runy (source e external_id)', 'Mostrar progresso já, sem retrabalho quando a integração chegar', 'ARES', '2026-11-20', true from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'b258423f-102c-4c27-8b7e-c41a45099af3', id, 'decisao', 'Benefício pode ser "só alunos" (pagamento confirmado) ou "todos"; padrão: só alunos', 'Benefícios são do projeto; quem ainda está conhecendo vê e resgata só o que for liberado', 'ARES', '2026-11-20', true from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'd9520722-f035-4c2e-99e9-ba1633872239', id, 'decisao', 'Benefícios de demonstração são exemplos com parceiros fictícios, marcados e só no modo local', 'Não inventar parceria real', 'ARES', '2026-11-20', true from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '90fdfd9b-2f7d-432f-b330-4099312fb9cc', id, 'decisao', 'Deploy sem banco com diagnóstico e login em "abre em breve" e noindex até SITE_INDEXABLE=1', 'CLI do Supabase na conta do SOMMA; nada de formulário que falha na mão do visitante', 'ARES', '2026-11-20', true from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '05296148-ff66-41ab-b84f-a0f4ff252521', id, 'decisao', 'Logo IRONMAN só na página da prova e no destaque, com aviso de marca e "sem vínculo com a organização"', 'Pedido do Alex; o briefing proíbe sugerir parceria', 'Alex / ARES', '2026-11-20', true from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '491958bc-5284-46f6-afe1-ac3084757ed3', id, 'decisao', 'Programação mostrada como "D-3 a dia da prova" da edição anterior, marcada como referência', 'A publicada cita o Mundial 2026; o Regulamento já é 2027', 'ARES', '2026-11-20', true from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '85de47e3-7b69-4b77-b8ed-538f44b64be8', id, 'decisao', 'Módulo Triathlon no BORA OS lê o schema tri (local via TRI_LOCAL_DIR); cadastro de benefícios fica no painel da página', 'Mesmo padrão do módulo Loja; sem CRM paralelo', 'ARES', '2026-11-20', true from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'ac1328df-ae93-4a02-a9a4-858796957780', id, 'decisao', 'Tabela de planos publicada como oficial do 70.3 (R$ 400/430/430/450, Pix e benefícios)', 'Decisão do Alex na pergunta sobre os valores escondidos', 'Alex', '2026-11-20', true from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'ecfa28aa-f975-4424-a116-50a9650d7544', id, 'decisao', 'Mobile como app iOS: sem zoom (maximum-scale=1, user-scalable=no), barra de abas, carrosséis, painel inferior', 'Pedido do Alex; inputs com 16 px evitam zoom no foco', 'Alex / ARES', '2026-11-20', true from projetos.projects where slug = 'bora-triathlon-70-3-brasilia' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'c5e7a807-311b-4a0b-b1af-340b6796cf0e', id, 'pendencia', 'Nenhuma registrada.', null, null, '2026-11-20', false from projetos.projects where slug = 'bora-digital-membership' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '6f44e275-3ffd-4bdd-8b5d-f6e32cac070a', id, 'marco', 'Projeto cadastrado no Vault.', null, null, '2026-11-11', true from projetos.projects where slug = 'bora-digital-membership' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '28fc814a-bbc9-4638-aa2a-3d3e7d23d985', id, 'pendencia', 'Nenhuma registrada.', null, null, '2026-11-20', false from projetos.projects where slug = 'bora-expansion-os' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '8b01e469-7464-46b4-b052-29d5edcd2326', id, 'marco', 'Projeto cadastrado no Vault.', null, null, '2026-11-11', true from projetos.projects where slug = 'bora-expansion-os' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '4cde4bd8-85d7-4b8b-a151-66345b4418e4', id, 'pendencia', 'Exposed schemas: só pelo painel do Supabase (config push substitui a lista inteira e o modo automático bloqueia).', null, null, '2026-11-20', false from projetos.projects where slug = 'projetos-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select 'dc4adec1-63da-4b8f-9ace-5e253b41a7e5', id, 'pendencia', 'Publicar o bora-os leva junto o módulo Loja (sessão E-commerce) e as correções de segurança de 05/11, cuja migration não está no banco (faltam builder.delete_lead e os.admin_complete_password_reset).', null, null, '2026-11-20', false from projetos.projects where slug = 'projetos-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '186b34ec-c9fc-42ce-b0bb-b7444a160ed9', id, 'pendencia', 'Site do Triathlon em produção: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY e TRI_REVALIDATE_SECRET; manter BORA_OS_ADAPTER=none até decidir captar leads (aviso de privacidade pendente).', null, null, '2026-11-20', false from projetos.projects where slug = 'projetos-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '63f1f28b-ce03-4f56-8392-6c3ee80f7ddc', id, 'pendencia', 'Deploys ao vivo: token da Vercel só de leitura (VERCEL_TOKEN) criado pelo Alex no painel; sem ele, retrato da CLI.', null, null, '2026-11-20', false from projetos.projects where slug = 'projetos-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '71d8bb35-35f7-472a-9639-e65ea66cdb4c', id, 'marco', 'site do Triathlon no ar já lendo a configuração do OS (com o padrão do código enquanto o banco não liga); OS pronto para publicar, aguardando banco', null, null, '2026-11-20', true from projetos.projects where slug = 'projetos-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '9d64c5ab-9de5-4783-b990-4a6fd509f401', id, 'marco', 'módulo local testado (telas desktop e celular, pendência, configuração, conflito de versão, validação, site lendo do OS)', null, null, '2026-11-20', true from projetos.projects where slug = 'projetos-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '855fd69f-757b-4f8e-ab14-a61c1db60927', id, 'decisao', 'Módulo dentro do BORA OS, não na loja (borausar)', 'Login, permissões e auditoria já existem no OS; a loja é vitrine pública', 'Alex', '2026-11-20', true from projetos.projects where slug = 'projetos-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '99e66493-b15d-4309-83ed-bc8c0f3604d3', id, 'decisao', 'Escopo completo: pastas e fichas, editar configuração do site, números e deploys', 'Pedido do Alex', 'Alex', '2026-11-20', true from projetos.projects where slug = 'projetos-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '643b9ffc-df66-487c-8202-b7464a832b3c', id, 'decisao', 'Fichas nascem do Vault e são atualizadas pela importação', 'O Vault já é a fonte de onde parou e por quê', 'Alex', '2026-11-20', true from projetos.projects where slug = 'projetos-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '4a8e6cdd-bf1d-43dd-ad25-af2ba9cc548e', id, 'decisao', 'Configuração do site com versão e histórico; o site cai no padrão do código se o OS falhar', 'Ninguém sobrescreve a edição de outra pessoa e nada some do ar', 'ARES', '2026-11-20', true from projetos.projects where slug = 'projetos-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '846dc134-74d0-4bbb-acf8-8900a54e466e', id, 'decisao', 'Salvar preço/oferta em produção pede o código do autenticador', 'Mexe em dinheiro e no que vai ao ar', 'ARES', '2026-11-20', true from projetos.projects where slug = 'projetos-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '471ffde4-ad9c-4f77-83d9-9db1e1a56d99', id, 'decisao', 'Variáveis da Vercel: só nomes, nunca valores', 'Segredos não passam pelo OS', 'ARES', '2026-11-20', true from projetos.projects where slug = 'projetos-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '167684f4-af22-4ed2-908d-af4faa1ea5bd', id, 'decisao', 'Nada de supabase config push nem db push no zivjyyapvbbaxkegzqys', 'O push tirou "loja" dos schemas expostos; histórico remoto só vai até 0014', 'ARES', '2026-11-20', true from projetos.projects where slug = 'projetos-bora' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '648e3427-434e-48f8-9142-aebc7389e0e5', id, 'pendencia', 'Existe a pasta ~/Projetos/Projeto RUN', null, null, '2026-11-20', false from projetos.projects where slug = 'runz' on conflict do nothing;
insert into projetos.items (id, project_id, kind, text, why, who, date, done) select '6ecd2cb0-b9cd-47b4-9697-4d1343226801', id, 'marco', 'Projeto cadastrado no Vault.', null, null, '2026-11-11', true from projetos.projects where slug = 'runz' on conflict do nothing;

-- ================================================================ histórico de migrations
insert into supabase_migrations.schema_migrations (version, name, statements) values
  ('20261030122606', 'security_critical_high', array[]::text[]),
  ('0025', 'tri_brasilia', array[]::text[]),
  ('0026', 'tri_area', array[]::text[]),
  ('0027', 'os_triathlon', array[]::text[]),
  ('0028', 'projetos', array[]::text[])
on conflict (version) do nothing;

commit;
