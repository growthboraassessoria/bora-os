-- Módulo Road to Boston no BORA OS (pedido do Alex em 23/11/2026).
-- A gestão do Road to Boston 2028 (schema rtb, no mesmo banco) passa a morar no OS, em /boston.
-- O OS decide quem entra no módulo (boston.read); o que cada pessoa faz lá dentro continua nos papéis do projeto
-- (rtb.user_roles: super_admin, technical_director, coach, commercial, membership_verifier, growth), conferidos também pelo RLS.
-- Só acrescenta linhas no catálogo de permissões. Aplicar junto com a publicação do módulo (ainda NÃO aplicada).

insert into os.permissions (key, module, label, description, sensitive, sort) values
  ('boston.read', 'boston', 'Entrar no Road to Boston', 'Abre o módulo Road to Boston. As telas e ações dependem do papel da pessoa no projeto (Road to Boston › Configurações › Papéis).', false, 800)
on conflict (key) do nothing;

insert into os.role_permissions (role_id, permission_key)
select r.id, p.key from os.roles r cross join os.permissions p
where p.module = 'boston' and r.slug in ('owner', 'admin')
on conflict do nothing;
