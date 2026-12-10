-- 0025 · aplicada em 20/11/2026 no zivjyyapvbbaxkegzqys pela CLI (db query -f, em transação, junto com supabase/manual/2026-11-20-sql-editor.sql) e registrada no histórico.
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
