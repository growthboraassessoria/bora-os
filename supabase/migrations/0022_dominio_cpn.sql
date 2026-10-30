-- Domínio público da LP: cpn.boraassessoria.com no lugar do endereço antigo da Vercel.
-- Idempotente. Também reescreve URL canônica gravada no SEO publicado.

update builder.sites
set
  domain = 'cpn.boraassessoria.com',
  production_url = 'https://cpn.boraassessoria.com',
  revalidate_url = 'https://cpn.boraassessoria.com/api/revalidate'
where id = 'vamos-em-frente'
   or production_url ilike '%lp-bora-campanha-nacional.vercel.app%'
   or domain ilike '%lp-bora-campanha-nacional.vercel.app%';

update builder.page_versions
set seo = replace(seo::text, 'https://lp-bora-campanha-nacional.vercel.app', 'https://cpn.boraassessoria.com')::jsonb
where seo::text like '%lp-bora-campanha-nacional.vercel.app%';

update builder.site_settings
set settings = jsonb_set(coalesce(settings, '{}'::jsonb), '{short_domain}', '"cpn.boraassessoria.com"')
where coalesce(settings->>'short_domain', '') in ('', 'lp-bora-campanha-nacional.vercel.app');
