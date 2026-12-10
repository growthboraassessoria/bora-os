-- 0037 · Recuperar a senha com CPF + e-mail do cadastro.
-- O CPF não é guardado: só o HMAC (chave no servidor do site). Serve para achar o cadastro, nunca para exibir.

alter table tri.athletes add column if not exists cpf_hash text;
create unique index if not exists athletes_cpf_hash_key on tri.athletes (cpf_hash) where cpf_hash is not null;

-- Estado da senha agora diz também se o CPF de recuperação existe.
create or replace function public.tri_area_password_state(p_athlete uuid) returns jsonb
language sql stable security definer set search_path = tri, public as $$
  select jsonb_build_object('hasPassword', a.password_hash is not null, 'setAt', a.password_set_at, 'hasCpf', a.cpf_hash is not null)
    from tri.athletes a where a.id = p_athlete
$$;

-- Grava o CPF (hash). 'ok' | 'taken' (já está em outro cadastro) | 'not_found'.
create or replace function public.tri_area_set_cpf(p_athlete uuid, p_hash text) returns text
language plpgsql security definer set search_path = tri, public as $$
begin
  if exists (select 1 from tri.athletes where cpf_hash = p_hash and id <> p_athlete) then return 'taken'; end if;
  update tri.athletes set cpf_hash = p_hash where id = p_athlete;
  return case when found then 'ok' else 'not_found' end;
end $$;

-- Recuperação: acha o cadastro pelo CPF (hash). O e-mail volta só para o servidor, que mostra mascarado.
create or replace function public.tri_area_by_cpf(p_hash text) returns jsonb
language sql stable security definer set search_path = tri, public as $$
  select jsonb_build_object('athleteId', a.id, 'email', a.email)
    from tri.athletes a where a.cpf_hash = p_hash and exists (select 1 from tri.leads l where l.athlete_id = a.id)
   limit 1
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.tri_area_password_state(uuid)',
    'public.tri_area_set_cpf(uuid, text)',
    'public.tri_area_by_cpf(text)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
