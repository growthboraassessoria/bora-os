-- 0027 · aplicada em 20/11/2026 no zivjyyapvbbaxkegzqys pela CLI (db query -f, em transação, junto com supabase/manual/2026-11-20-sql-editor.sql) e registrada no histórico.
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
