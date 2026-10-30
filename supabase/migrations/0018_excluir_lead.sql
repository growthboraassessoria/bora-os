-- 0018 · Excluir cadastro da base: some da lista, libera e-mail/telefone/CPF.
-- Quem essa pessoa indicou continua; o vínculo de indicação é desfeito.
-- Eventos da LP ficam sem lead_id (funil anônimo). Permissão sensível, só dono e admin.

insert into os.permissions (key, module, label, description, sensitive, sort) values
  ('builder.leads.delete', 'builder', 'Excluir cadastros', 'Apagar a pessoa da base de cadastros. Não tem volta.', true, 65)
on conflict (key) do nothing;

insert into os.role_permissions (role_id, permission_key)
select r.id, 'builder.leads.delete' from os.roles r
where r.slug in ('owner', 'admin')
on conflict do nothing;

create or replace function builder._delete_lead(ctx jsonb, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.leads;
begin
  perform os.require(ctx, 'builder.leads.delete');
  select * into l from public.leads where id = p_id for update;
  if not found or not os.ctx_in_scope(ctx, l.state, l.site_id) then raise exception 'nao_encontrado'; end if;

  update public.leads set referred_by = null where referred_by = l.referral_code;
  update public.events set lead_id = null, ip_hash = null, user_agent = null where lead_id = p_id;
  update public.referral_clicks set owner_lead_id = null, ip_hash = null, user_agent = null where owner_lead_id = p_id;
  delete from public.qualification_answers where lead_id = p_id;
  delete from public.founder_status where lead_id = p_id;
  delete from public.leads where id = p_id;

  return jsonb_build_object('ok', true, 'id', p_id, 'bora_number', l.bora_number);
end $$;

create or replace function builder.delete_lead(p_id uuid) returns jsonb
language sql security definer set search_path = '' as $$
  select builder._delete_lead(os.ctx(), p_id)
$$;

revoke execute on function builder.delete_lead(uuid) from public, anon;
grant execute on function builder.delete_lead(uuid) to authenticated;
grant execute on function builder._delete_lead(jsonb, uuid), builder.delete_lead(uuid) to service_role;
