-- Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
--
-- Last gate before the copy replaces staging: any e-mail or Brazilian mobile number left outside the configuration
-- tables means a column the sanitizer does not know yet, so the refresh stops instead of leaking it.
-- Configuration tables hold the company's own contacts (site, templates, robot texts) and the team's e-mails.
do $$
declare
  column_row record;
  found_rows bigint;
  leaks text := '';
begin
  for column_row in
    select table_schema as schema_name, table_name, column_name from information_schema.columns
    where table_schema not in ('pg_catalog', 'information_schema', 'drizzle')
      and data_type in ('text', 'character varying', 'jsonb', 'json', 'ARRAY')
      and (table_schema || '.' || table_name) not in (
        'public.tenants', 'public.company_profiles', 'public.faq_entries', 'public.bot_menu_options',
        'public.entity_translations', 'public.booking_seasons', 'public.suggestion_rules', 'public.coupon_campaigns',
        'notification.templates', 'content.posts', 'link_hub.links', 'catalog.products', 'catalog.catalogs',
        'meta_whatsapp.flow_graphs', 'meta_whatsapp.settings', 'meta_whatsapp.quick_replies', 'coupons.campaigns',
        'customer.settings', 'recipes.recipes', 'recipes.ingredients'
      )
      and not (table_schema = 'user' and table_name = 'users' and column_name = 'email')
  loop
    execute format(
      'select count(*) from %I.%I where %I::text ~ %L and %I::text !~ %L',
      column_row.schema_name, column_row.table_name, column_row.column_name,
      '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', column_row.column_name, '@exemplo\.invalid'
    ) into found_rows;
    if found_rows > 0 then
      leaks := leaks || format('%s.%s.%s (e-mail) ', column_row.schema_name, column_row.table_name, column_row.column_name);
    end if;
    execute format(
      'select count(*) from %I.%I where %I::text ~ %L',
      column_row.schema_name, column_row.table_name, column_row.column_name, '(^|[^0-9])55[1-9][1-9]9[0-9]{8}([^0-9]|$)'
    ) into found_rows;
    if found_rows > 0 then
      leaks := leaks || format('%s.%s.%s (telefone) ', column_row.schema_name, column_row.table_name, column_row.column_name);
    end if;
  end loop;
  if leaks <> '' then
    raise exception 'personal data left in: %', leaks;
  end if;
end $$;
