-- 0026 · aplicada em 20/11/2026 no zivjyyapvbbaxkegzqys pela CLI (db query -f, em transação, junto com supabase/manual/2026-11-20-sql-editor.sql) e registrada no histórico.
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
