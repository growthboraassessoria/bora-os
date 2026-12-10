-- 0036 · Área do atleta: entrar com e-mail e senha (sem depender de envio de e-mail).
-- A senha nunca chega ao banco: o site guarda só o hash scrypt (com sal). password_set_at invalida links de "criar senha" antigos.

alter table tri.athletes
  add column if not exists password_hash text,
  add column if not exists password_set_at timestamptz;

-- Login: devolve o hash para o servidor do site conferir (nunca para o navegador).
create or replace function public.tri_area_password_by_email(p_email text) returns jsonb
language sql stable security definer set search_path = tri, public as $$
  select jsonb_build_object('athleteId', a.id, 'firstName', split_part(a.full_name, ' ', 1), 'hash', a.password_hash)
    from tri.athletes a
   where lower(a.email) = lower(p_email) and exists (select 1 from tri.leads l where l.athlete_id = a.id)
   limit 1
$$;

-- Estado da senha de um atleta (para o perfil e para validar o link de "criar senha").
create or replace function public.tri_area_password_state(p_athlete uuid) returns jsonb
language sql stable security definer set search_path = tri, public as $$
  select jsonb_build_object('hasPassword', a.password_hash is not null, 'setAt', a.password_set_at)
    from tri.athletes a where a.id = p_athlete
$$;

create or replace function public.tri_area_set_password(p_athlete uuid, p_hash text) returns boolean
language plpgsql security definer set search_path = tri, public as $$
begin
  if p_hash is null or p_hash !~ '^scrypt\$' then raise exception 'hash_invalido'; end if;
  update tri.athletes set password_hash = p_hash, password_set_at = now() where id = p_athlete;
  return found;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.tri_area_password_by_email(text)',
    'public.tri_area_password_state(uuid)',
    'public.tri_area_set_password(uuid, text)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
