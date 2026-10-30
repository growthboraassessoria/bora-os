-- 0020 · API REST de cadastros para sistemas externos (CRM, mídia, n8n).
-- Autentica com a mesma chave MCP (bos_…). Contato completo só com exportar + dados pessoais.
-- Cada chamada entra em mcp.calls; lista com contato também entra na auditoria (leads.exported).

create index if not exists leads_updated_idx on public.leads (updated_at desc);

insert into mcp.tools (name, description, required_perm, write, enabled, sort) values
  ('exportar_cadastros', 'Lista completa dos cadastros para integrar outro sistema. Contato completo só com dados pessoais.', 'builder.leads.export', false, true, 25),
  ('ver_cadastro_completo', 'Ficha completa de um cadastro por BORA ID, código ou UUID, com respostas, check-ins e origem.', 'builder.leads.export', false, true, 35)
on conflict (name) do update set description = excluded.description, required_perm = excluded.required_perm, sort = excluded.sort;

-- Pacote único do cadastro: os campos da ficha + o que o outro sistema precisa para CRM e mídia.
create or replace function builder._api_pack(l public.leads, show_pii boolean, detail boolean)
returns jsonb
language sql stable set search_path = '' as $$
  select builder._lead_json(l, show_pii) || jsonb_build_object(
    'bora_id', '#' || lpad(l.bora_number::text, 4, '0'),
    'full_name', l.first_name || ' ' || l.last_name,
    'whatsapp', case when show_pii and l.anonymized_at is null and l.phone ~ '^\d{10,11}$' then '55' || l.phone else null end,
    'geo', (select jsonb_build_object('lat', c.lat, 'lng', c.lng, 'ibge', c.ibge, 'approx', c.approx_location)
            from public.cities c where c.slug = l.city_slug),
    'tags', coalesce((select jsonb_agg(t.name order by t.name)
                      from builder.lead_tags lt join builder.tags t on t.id = lt.tag_id where lt.lead_id = l.id), '[]'::jsonb),
    'answers', coalesce((select jsonb_object_agg(a.question, a.answer)
                         from public.qualification_answers a where a.lead_id = l.id), '{}'::jsonb),
    'founder', (select jsonb_build_object(
                  'number', fs.founder_number, 'status', fs.status, 'city_slug', fs.city_slug,
                  'amount', fs.amount, 'purchased_at', fs.purchased_at, 'provider', fs.provider)
                from public.founder_status fs where fs.lead_id = l.id),
    'referrals', jsonb_build_object(
      'code', l.referral_code,
      'referred_by', l.referred_by,
      'direct', (select count(*)::int from public.leads x where x.referred_by = l.referral_code),
      'clicks', (select count(*)::int from public.referral_clicks c where c.referral_code = l.referral_code)),
    'checkins', coalesce((
      select jsonb_agg(jsonb_build_object(
        'at', e.created_at,
        'unit_id', e.props->>'unit_id',
        'city', e.props->>'unit_city',
        'spot', nullif(e.props->>'unit_spot', ''),
        'uf', e.props->>'unit_uf',
        'via', e.props->>'via') order by e.created_at desc)
      from public.events e where e.lead_id = l.id and e.name = 'unit_checkin'), '[]'::jsonb)
  ) || case when not detail then '{}'::jsonb else jsonb_build_object(
    'referrer', (select jsonb_build_object(
                   'id', r.id, 'bora_id', '#' || lpad(r.bora_number::text, 4, '0'), 'bora_number', r.bora_number,
                   'name', r.first_name || ' ' || r.last_name, 'city', r.city, 'state', r.state)
                 from public.leads r where r.referral_code = l.referred_by),
    'referred', coalesce((select jsonb_agg(jsonb_build_object(
                   'id', x.id, 'bora_id', '#' || lpad(x.bora_number::text, 4, '0'), 'bora_number', x.bora_number,
                   'name', x.first_name || ' ' || x.last_name, 'city', x.city, 'state', x.state, 'created_at', x.created_at)
                 order by x.created_at desc) from public.leads x where x.referred_by = l.referral_code), '[]'::jsonb),
    'network', public.referral_network(l.referral_code)::jsonb,
    'events', coalesce((select jsonb_agg(jsonb_build_object(
                   'name', e.name, 'at', e.created_at, 'path', e.path, 'props', e.props)
                 order by e.created_at desc)
                 from (select * from public.events e where e.lead_id = l.id order by e.created_at desc limit 100) e), '[]'::jsonb),
    'notes', coalesce((select jsonb_agg(jsonb_build_object(
                   'id', n.id, 'body', n.body, 'at', n.created_at, 'author', m.full_name)
                 order by n.created_at desc)
                 from builder.lead_notes n left join os.members m on m.user_id = n.created_by
                 where n.lead_id = l.id), '[]'::jsonb)
  ) end;
$$;

create or replace function builder._api_list_cadastros(ctx jsonb, f jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  q text := nullif(trim(coalesce(f->>'q', f->>'busca', '')), '');
  qd text := regexp_replace(coalesce(q, ''), '\D', '', 'g');
  pii boolean := os.ctx_has(ctx, 'builder.leads.pii');
  show boolean := pii;
  lim int := least(greatest(coalesce((f->>'limit')::int, (f->>'limite')::int, 50), 1), 100);
  off int := greatest(coalesce((f->>'offset')::int, (f->>'pular')::int, 0), 0);
  v_sort text := coalesce(nullif(f->>'sort', ''), case when coalesce(f->>'updated_since', f->>'atualizado_desde') is not null then 'updated_at' else 'created_at' end);
  v_dir text;
  v_uf text := nullif(upper(trim(coalesce(f->>'uf', ''))), '');
  v_city text := nullif(trim(coalesce(f->>'city_slug', f->>'cidade', '')), '');
  v_site text := nullif(trim(coalesce(f->>'site_id', f->>'site', '')), '');
  v_source text := nullif(trim(coalesce(f->>'source', f->>'fonte', '')), '');
  v_origin text := nullif(trim(coalesce(f->>'origin', f->>'origem', '')), '');
  v_from text := nullif(trim(coalesce(f->>'created_since', f->>'criado_desde', f->>'from', '')), '');
  v_to text := nullif(trim(coalesce(f->>'created_until', f->>'criado_ate', f->>'to', '')), '');
  v_upd text := nullif(trim(coalesce(f->>'updated_since', f->>'atualizado_desde', '')), '');
  v_anon boolean := coalesce((f->>'include_anonymized')::boolean, (f->>'incluir_anonimizados')::boolean, false);
  v_ref text := coalesce(f->>'referred', f->>'indicado');
  v_ans text := coalesce(f->>'answered', f->>'respondeu');
  v_found text := coalesce(f->>'founder', f->>'fundador');
  v_mkt text := coalesce(f->>'marketing', '');
  total int; rows jsonb;
begin
  perform os.require(ctx, 'builder.leads.export');
  if q is not null and (position('@' in q) > 0 or length(qd) >= 8) and not pii then
    raise exception 'sem_permissao: builder.leads.pii' using errcode = '42501';
  end if;
  if v_sort not in ('created_at', 'updated_at', 'bora_number') then v_sort := 'created_at'; end if;
  v_dir := case
    when f->>'dir' in ('asc', 'desc') then f->>'dir'
    when v_sort = 'updated_at' then 'asc'
    else 'desc' end;

  create temp table if not exists _api_hits (id uuid primary key) on commit drop;
  truncate _api_hits;
  insert into _api_hits
  select l.id from public.leads l
  where os.ctx_in_scope(ctx, l.state, l.site_id)
    and (v_anon or l.anonymized_at is null)
    and (v_site is null or l.site_id = v_site)
    and (v_uf is null or l.state = v_uf)
    and (v_city is null or l.city_slug = v_city)
    and (v_source is null or l.utm_source = v_source or (v_source = '(direto)' and l.utm_source is null))
    and (v_origin is null or l.source = v_origin)
    and (v_ref is null or v_ref::boolean = (l.referred_by is not null))
    and (v_mkt = '' or v_mkt::boolean = l.marketing_consent)
    and (v_from is null or l.created_at >= v_from::timestamptz)
    and (v_to is null or l.created_at < v_to::timestamptz)
    and (v_upd is null or coalesce(l.updated_at, l.created_at) >= v_upd::timestamptz)
    and (v_ans is null or v_ans::boolean = exists (select 1 from public.qualification_answers a where a.lead_id = l.id))
    and (v_found is null or v_found::boolean = exists (select 1 from public.founder_status fs where fs.lead_id = l.id and fs.status = 'active'))
    and (q is null
      or (l.first_name || ' ' || l.last_name) ilike '%' || q || '%'
      or l.referral_code ilike q || '%'
      or l.city ilike q || '%'
      or ltrim(q, '#') ~ '^\d{1,7}$' and l.bora_number = ltrim(q, '#')::int
      or (pii and (lower(l.email) = lower(q) or l.email ilike q || '%' or (length(qd) >= 8 and (l.phone like '%' || qd || '%' or l.cpf = qd)))));
  select count(*) into total from _api_hits;

  execute format($f$
    select coalesce(jsonb_agg(j order by rn), '[]'::jsonb) from (
      select builder._api_pack(l, $1, false) as j, row_number() over (order by l.%I %s, l.id) as rn
      from public.leads l join _api_hits h on h.id = l.id
      order by l.%I %s, l.id limit $2 offset $3) s $f$, v_sort, v_dir, v_sort, v_dir)
  into rows using show, lim, off;

  perform os.write_audit('leads.exported', 'public.leads', null, null, null,
    jsonb_build_object('via', 'api', 'rows', jsonb_array_length(rows), 'pii', show, 'total', total,
      'filters', coalesce(f, '{}'::jsonb) - 'q' - 'busca'));

  return jsonb_build_object(
    'data', rows,
    'meta', jsonb_build_object(
      'total', total, 'limit', lim, 'offset', off,
      'has_more', (off + jsonb_array_length(rows) < total),
      'next_offset', case when off + jsonb_array_length(rows) < total then off + jsonb_array_length(rows) else null end,
      'pii', show, 'generated_at', now()));
end $$;

create or replace function builder._api_get_cadastro(ctx jsonb, p_ident text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  l public.leads;
  ident text := trim(coalesce(p_ident, ''));
  show boolean;
begin
  perform os.require(ctx, 'builder.leads.export');
  if ident = '' then raise exception 'nao_encontrado'; end if;

  if ident ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select * into l from public.leads where id = ident::uuid;
  elsif ltrim(ident, '#') ~ '^\d{1,7}$' then
    select * into l from public.leads where bora_number = ltrim(ident, '#')::int;
  else
    select * into l from public.leads where referral_code = upper(ident);
  end if;

  if not found or not os.ctx_in_scope(ctx, l.state, l.site_id) then raise exception 'nao_encontrado'; end if;
  show := os.ctx_has(ctx, 'builder.leads.pii');
  if show then
    perform os.write_audit('pii.revealed', 'public.leads', l.id::text, null, null,
      jsonb_build_object('bora_number', l.bora_number, 'via', 'api'));
  end if;
  return jsonb_build_object('data', builder._api_pack(l, show, true));
end $$;

-- Gateway MCP: as duas ferramentas novas entram no case; o resto permanece.
create or replace function mcp.call(p_hash text, p_tool text, p_args jsonb, p_ip text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  ctx jsonb := mcp._auth(p_hash, p_ip);
  t mcp.tools; started timestamptz := clock_timestamp(); res jsonb; cid uuid; n int; lead_id uuid; a jsonb := coalesce(p_args, '{}'::jsonb);
  safe_args jsonb;
begin
  safe_args := os.mask_pii(a);
  if ctx is null then
    insert into mcp.calls (connection_id, tool, args, status, error, ip) values (null, p_tool, safe_args, 'denied', 'chave_invalida', p_ip);
    return jsonb_build_object('error', 'chave_invalida');
  end if;
  cid := (ctx->>'connection')::uuid;
  select count(*) into n from mcp.calls where connection_id = cid and at > now() - interval '1 minute';
  if n >= 60 then
    insert into mcp.calls (connection_id, tool, args, status, error, ip) values (cid, p_tool, safe_args, 'denied', 'limite_por_minuto', p_ip);
    return jsonb_build_object('error', 'limite_por_minuto');
  end if;
  select * into t from mcp.tools where name = p_tool;
  if not found or not t.enabled or not os.ctx_has(ctx, t.required_perm)
     or not (ctx->'tools' is null or jsonb_typeof(ctx->'tools') = 'null' or ctx->'tools' ? p_tool) then
    insert into mcp.calls (connection_id, tool, args, status, error, ip) values (cid, p_tool, safe_args, 'denied', 'ferramenta_nao_liberada', p_ip);
    return jsonb_build_object('error', 'ferramenta_nao_liberada');
  end if;

  perform set_config('bora.actor_type', 'mcp', true);
  perform set_config('bora.actor_id', cid::text, true);
  begin
    if p_tool in ('ver_cadastro', 'atualizar_cadastro') then
      select l.id into lead_id from public.leads l
      where (a->>'bora_id' is not null and l.bora_number = ltrim(a->>'bora_id', '#')::int) or (a->>'codigo' is not null and l.referral_code = upper(a->>'codigo'))
         or (a->>'id' is not null and l.id::text = a->>'id') limit 1;
      if lead_id is null then raise exception 'nao_encontrado'; end if;
    end if;
    res := case p_tool
      when 'resumo_campanha' then builder._dashboard(ctx, jsonb_build_object('from', a->>'de', 'to', a->>'ate', 'uf', a->>'uf', 'site_id', a->>'site'))
      when 'buscar_cadastros' then builder._search_leads(ctx, jsonb_strip_nulls(jsonb_build_object('q', a->>'busca', 'uf', a->>'uf', 'city_slug', a->>'cidade',
          'source', a->>'origem', 'referred', a->'indicado', 'from', a->>'de', 'to', a->>'ate', 'limit', coalesce((a->>'limite')::int, 25), 'offset', a->>'pular')))
      when 'ver_cadastro' then builder._get_lead(ctx, lead_id, coalesce((a->>'revelar')::boolean, false)) - 'history' - 'events'
      when 'exportar_cadastros' then builder._api_list_cadastros(ctx, a)
      when 'ver_cadastro_completo' then builder._api_get_cadastro(ctx, coalesce(a->>'id', a->>'bora_id', a->>'codigo'))
      when 'ranking_cidades' then builder._cities(ctx, jsonb_strip_nulls(jsonb_build_object('uf', a->>'uf', 'site_id', a->>'site')))
      when 'rede_indicacao' then jsonb_build_object('rede', builder._referral_tree(ctx, a->>'codigo'))
      when 'origem_cadastros' then builder._origins(ctx, jsonb_strip_nulls(jsonb_build_object('from', a->>'de', 'to', a->>'ate', 'touch', a->>'toque')))
      when 'respostas_qualificacao' then builder._qualification(ctx, jsonb_strip_nulls(jsonb_build_object('uf', a->>'uf')))
      when 'eventos_recentes' then jsonb_build_object('eventos', builder._recent_events(ctx, jsonb_strip_nulls(jsonb_build_object('name', a->>'evento', 'limit', coalesce((a->>'limite')::int, 50)))))
      when 'criar_cadastro' then builder._create_lead(ctx, a)
      when 'atualizar_cadastro' then builder._update_lead(ctx, lead_id, coalesce(a->'campos', '{}'::jsonb))
    end;
    insert into mcp.calls (connection_id, tool, args, status, rows, duration_ms, ip)
    values (cid, p_tool, safe_args, 'ok', coalesce(jsonb_array_length(case when jsonb_typeof(res->'rows') = 'array' then res->'rows' when jsonb_typeof(res->'data') = 'array' then res->'data' end), 1),
      extract(milliseconds from clock_timestamp() - started)::int, p_ip);
    return res;
  exception when others then
    insert into mcp.calls (connection_id, tool, args, status, error, duration_ms, ip)
    values (cid, p_tool, safe_args, case when sqlstate = '42501' then 'denied' else 'error' end, left(sqlerrm, 200), extract(milliseconds from clock_timestamp() - started)::int, p_ip);
    return jsonb_build_object('error', left(sqlerrm, 200));
  end;
end $$;

-- REST: o Next só encaminha método, caminho e query. O banco autentica, limita, registra e monta a resposta.
create or replace function mcp.rest(p_hash text, p_method text, p_path text, p_query jsonb, p_ip text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  method text := upper(trim(coalesce(p_method, 'GET')));
  path text := regexp_replace(trim(coalesce(p_path, '')), '/$', '');
  ident text;
  tool text;
  args jsonb;
  res jsonb;
  code text;
  status int;
  msg text;
begin
  if method <> 'GET' then
    return jsonb_build_object('status', 405, 'body', jsonb_build_object('ok', false,
      'error', jsonb_build_object('code', 'metodo_nao_permitido', 'message', 'Esta API aceita só GET.')));
  end if;
  if path in ('', '/') then
    return jsonb_build_object('status', 404, 'body', jsonb_build_object('ok', false,
      'error', jsonb_build_object('code', 'nao_encontrado', 'message', 'Recurso não encontrado.')));
  end if;
  if path in ('/cadastros', 'cadastros') then
    tool := 'exportar_cadastros';
    args := coalesce(p_query, '{}'::jsonb);
  elsif path ~ '^/?cadastros/.+' then
    tool := 'ver_cadastro_completo';
    ident := regexp_replace(path, '^/?cadastros/', '');
    args := jsonb_build_object('id', ident);
  else
    return jsonb_build_object('status', 404, 'body', jsonb_build_object('ok', false,
      'error', jsonb_build_object('code', 'nao_encontrado', 'message', 'Recurso não encontrado.')));
  end if;

  res := mcp.call(p_hash, tool, args, p_ip);
  if res ? 'error' then
    code := res->>'error';
    status := case
      when code = 'chave_invalida' then 401
      when code = 'limite_por_minuto' then 429
      when code in ('ferramenta_nao_liberada') or code like 'sem_permissao%' then 403
      when code like 'nao_encontrado%' then 404
      else 400 end;
    msg := case
      when code = 'chave_invalida' then 'Chave inválida, vencida ou revogada.'
      when code = 'limite_por_minuto' then 'Limite de 60 chamadas por minuto. Espere e tente de novo.'
      when code = 'ferramenta_nao_liberada' then 'Esta chave não pode exportar cadastros. Ela precisa das permissões Exportar cadastros e Ver dados pessoais.'
      when code like 'sem_permissao%' then 'Esta chave não tem permissão para este recurso.'
      when code like 'nao_encontrado%' then 'Cadastro não encontrado, ou está fora do escopo desta chave.'
      else left(code, 200) end;
    return jsonb_build_object('status', status, 'body', jsonb_build_object('ok', false,
      'error', jsonb_build_object('code', case
        when code like 'sem_permissao%' then 'sem_permissao'
        when code like 'nao_encontrado%' then 'nao_encontrado'
        else code end, 'message', msg)));
  end if;
  return jsonb_build_object('status', 200, 'body', jsonb_build_object('ok', true) || res);
end $$;

revoke execute on function mcp.rest(text, text, text, jsonb, text) from public, anon, authenticated;
grant execute on function mcp.rest(text, text, text, jsonb, text) to mcp_gateway, service_role;
grant execute on function mcp.call(text, text, jsonb, text) to mcp_gateway, service_role;
revoke execute on function builder._api_pack(public.leads, boolean, boolean), builder._api_list_cadastros(jsonb, jsonb), builder._api_get_cadastro(jsonb, text) from public, anon, authenticated;
grant execute on function builder._api_pack(public.leads, boolean, boolean), builder._api_list_cadastros(jsonb, jsonb), builder._api_get_cadastro(jsonb, text) to service_role;
