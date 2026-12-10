-- 0035 · Painel do Triathlon no BORA OS: cadastro pela equipe, área do atleta (benefícios e resgates) e modo suporte.
-- Aplicada pela CLI (db query -f em transação) e registrada no histórico. Nunca db push.
insert into os.permissions (key, module, label, description, sensitive, sort) values
  ('tri.leads.manage', 'tri', 'Cadastrar e editar atletas', 'Cadastrar atleta pela equipe, mudar etapa, situação comercial e início da preparação.', false, 630),
  ('tri.area.manage', 'tri', 'Gerir a área do atleta', 'Benefícios, resgates e o WhatsApp de vendas do site.', false, 640),
  ('tri.support', 'tri', 'Ver como o atleta', 'Abrir a área do atleta como ele vê, só leitura. Pede o código do autenticador e fica na auditoria.', true, 650)
on conflict (key) do nothing;

insert into os.role_permissions (role_id, permission_key)
select r.id, p.key from os.roles r cross join os.permissions p
where p.key in ('tri.leads.manage','tri.area.manage','tri.support') and r.slug in ('owner','admin')
on conflict do nothing;

insert into os.role_permissions (role_id, permission_key)
select r.id, p.key from os.roles r cross join os.permissions p
where p.key in ('tri.leads.manage','tri.area.manage') and r.slug = 'triathlon'
on conflict do nothing;
