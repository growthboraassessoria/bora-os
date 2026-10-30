-- Correções dos achados altos de 30/10/2026:
-- avatar privado, exclusão transacional e reset com revogação obrigatória.

-- ── Avatares privados ──────────────────────────────────────────────────
update storage.buckets
set public = false,
    file_size_limit = 2097152,
    allowed_mime_types = array['image/webp']
where id = 'avatars';

drop policy if exists "avatars leitura publica" on storage.objects;

update public.leads
set photo_url = regexp_replace(
  split_part(photo_url, '/storage/v1/object/public/avatars/', 2),
  '\?.*$',
  ''
)
where photo_url like '%/storage/v1/object/public/avatars/%';

-- ── Exclusão no banco, sob sessão e escopo do membro ──────────────────
create or replace function builder._delete_lead(ctx jsonb, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.leads;
begin
  perform os.require(ctx, 'builder.leads.delete');
  select * into l from public.leads where id = p_id for update;
  if not found or not os.ctx_in_scope(ctx, l.state, l.site_id) then
    raise exception 'nao_encontrado';
  end if;

  update public.leads set referred_by = null where referred_by = l.referral_code;
  update public.events set lead_id = null, ip_hash = null, user_agent = null where lead_id = p_id;
  update public.referral_clicks set owner_lead_id = null, ip_hash = null, user_agent = null where owner_lead_id = p_id;
  delete from public.qualification_answers where lead_id = p_id;
  delete from public.founder_status where lead_id = p_id;
  delete from builder.lead_notes where lead_id = p_id;
  delete from builder.lead_tags where lead_id = p_id;
  delete from public.leads where id = p_id;

  perform os.write_audit(
    'delete',
    'public.leads',
    p_id::text,
    null,
    null,
    jsonb_build_object('bora_number', l.bora_number, 'city', l.city, 'state', l.state)
  );
  return jsonb_build_object('ok', true, 'id', p_id, 'bora_number', l.bora_number);
end $$;

create or replace function builder.delete_lead(p_id uuid) returns jsonb
language sql security definer set search_path = '' as $$
  select builder._delete_lead(os.ctx(), p_id)
$$;

revoke execute on function builder._delete_lead(jsonb, uuid) from public, anon, authenticated;
revoke execute on function builder.delete_lead(uuid) from public, anon;
grant execute on function builder.delete_lead(uuid) to authenticated;
grant execute on function builder._delete_lead(jsonb, uuid), builder.delete_lead(uuid) to service_role;

-- ── Reset de senha só conclui depois de revogar todas as sessões ──────
create or replace function os.admin_complete_password_reset(p_actor uuid, p_user_id uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  if p_actor = p_user_id then
    raise exception 'acao_no_proprio_usuario';
  end if;
  if not exists (
    select 1
    from os.members m
    join os.member_roles mr on mr.user_id = m.user_id
    join os.role_permissions rp on rp.role_id = mr.role_id
    where m.user_id = p_actor
      and m.status = 'active'
      and rp.permission_key = 'admin.members.manage'
  ) then
    raise exception 'sem_permissao' using errcode = '42501';
  end if;

  update os.members
  set must_change_password = true, updated_at = now()
  where user_id = p_user_id;
  if not found then raise exception 'membro_nao_encontrado'; end if;

  delete from auth.sessions where user_id = p_user_id;
  get diagnostics n = row_count;

  perform set_config('bora.actor_type', 'member', true);
  perform set_config('bora.actor_id', p_actor::text, true);
  perform os.write_audit('auth.password_reset', 'os.members', p_user_id::text, null, null, '{}'::jsonb);
  perform os.write_audit('sessions.ended', 'os.members', p_user_id::text, null, null, jsonb_build_object('count', n, 'reason', 'password_reset'));
  return n;
end $$;

revoke execute on function os.admin_complete_password_reset(uuid, uuid) from public, anon, authenticated;
grant execute on function os.admin_complete_password_reset(uuid, uuid) to service_role;
