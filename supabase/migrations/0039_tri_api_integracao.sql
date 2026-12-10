-- 0039 · Integração do BORA Triathlon (Audacia, CRM, n8n): ferramenta da API de candidatos.
-- A rota /api/v1/triathlon/candidatos valida a chave com mcp.describe (mesmas regras de chave, IP, validade e permissões)
-- e registra cada chamada em mcp.calls. Aplicada em produção em 03/12/2026 pela chave de serviço (upsert da linha abaixo).
insert into mcp.tools (name, description, required_perm, write, enabled, sort) values
  ('exportar_candidatos_triathlon', 'Lista dos candidatos do BORA Triathlon 70.3 para integrar outro sistema (Audacia, CRM, n8n). Contato completo só com dados pessoais do Triathlon.', 'tri.leads.read', false, true, 27)
on conflict (name) do update set description = excluded.description, required_perm = excluded.required_perm, sort = excluded.sort;
