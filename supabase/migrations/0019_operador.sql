-- 0019 · Operador: papel e permissão para validar carteirinha nas unidades.
-- A tela /operador lê o QR (link /r/{codigo}) ou busca por nome/BORA ID.
-- Check-in grava um evento unit_checkin. Idempotente.

insert into os.permissions (key, module, label, description, sensitive, sort) values
  ('operador.checkin', 'operador', 'Validar entrada', 'Ler a carteirinha e confirmar a entrada na unidade.', false, 400)
on conflict (key) do nothing;

insert into os.roles (slug, name, description, is_system)
values ('operador', 'Operador', 'Só a área Operador: lê o QR da carteirinha e confirma a entrada na unidade. Não vê o Builder.', true)
on conflict (slug) do nothing;

insert into os.role_permissions (role_id, permission_key)
select r.id, 'operador.checkin' from os.roles r
where r.slug in ('owner', 'admin', 'operador')
on conflict do nothing;
