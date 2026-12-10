-- Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
--
-- Runs on the temporary copy of production, already migrated to the staging schema, before it replaces staging.
-- What leaves here: configuration as production has it (company, units, packages, prices, menu, site texts, photos,
-- rules, robot flows, templates) and the operational records with every guest made fictional.
-- What never leaves: conversations, messages, e-mails sent, sessions, tokens, push devices, payment payloads,
-- invoices, audit trail and every sealed secret of production (staging puts its own back afterwards).

-- Conversations and everything that quotes them (decision of 2026-12-04: not copied).
delete from public.whatsapp_media_objects media
  where exists (select 1 from meta_whatsapp.documents document where document.upload_id = media.key)
     or exists (select 1 from meta_whatsapp.messages message where strpos(coalesce(message.payload::text, ''), media.key) > 0);
delete from meta_whatsapp.documents;
delete from meta_whatsapp.messages;
delete from meta_whatsapp.sessions;
truncate public.whatsapp_inbound_jobs, public.whatsapp_outbound_jobs, public.whatsapp_contingency_replies,
  public.whatsapp_conversation_attributions, public.whatsapp_webhook_nonces, public.welcome_sticker_deliveries,
  public.site_chat_visitors, public.email_outbox, public.audit_events, public.auth_tokens, public.auth_lockouts,
  public.login_lockouts, public.guest_sessions, public.guest_account_challenges, public.reservation_claim_tokens,
  public.data_deletion_requests, public.marketing_conversion_jobs, public.notification_queue_jobs,
  public.channel_push_signals, public.service_invoices;
truncate notification.queue_jobs, notification.deliveries, notification.notifications, notification.devices,
  notification.suppressions;
truncate job_queue.jobs;
truncate "user".refresh_tokens, "user".password_reset_tokens, "user".account_challenges, "user".login_lockouts;
truncate payment.payment_webhook_events, payment.charge_refunds;

-- Sealed secrets of production: none survives, staging restores its own rows after this file.
truncate public.company_payment_connections, public.channel_connections, public.company_certificates,
  public.evolution_lines, public.channel_room_links;

-- Guests and customers become fictional; ids, dates, values and statuses stay so the agenda and reports look real.
update public.contacts target set name = 'Hóspede ' || source.number, phone = '5501' || lpad(source.number::text, 9, '0')
  from (select id, row_number() over (order by created_at, id) as number from public.contacts) source
  where source.id = target.id;

update public.guest_accounts target set
  name = 'Hóspede ' || source.number,
  email = 'hospede-' || source.number || '@exemplo.invalid',
  phone = case when target.phone is null then null else '5502' || lpad(source.number::text, 9, '0') end,
  password_hash = null, cpf_hash = null, cpf_last_digits = null, cpf_person_hash = null,
  failed_logins = 0, locked_until = null
  from (select id, row_number() over (order by created_at, id) as number from public.guest_accounts) source
  where source.id = target.id;

update public.reservations target set
  guest_name = 'Hóspede ' || source.number,
  guest_phone = '5503' || lpad(source.number::text, 9, '0'),
  guest_email = case when target.guest_email is null then null else 'reserva-' || source.number || '@exemplo.invalid' end,
  booker_birth_date = null, occasion_note = null, loves_note = null, notes = '', status_note = '',
  billing_cnpj = null, billing_legal_name = null, billing_trade_name = null, billing_address = null
  from (select id, row_number() over (order by created_at, id) as number from public.reservations) source
  where source.id = target.id;

update public.reservation_companions set
  name = 'Acompanhante ' || position, document_kind = null, document_value = null, phone = null,
  birth_date = null, notes = '', dietary_notes = '';

update public.visit_requests target set
  guest_name = 'Visitante ' || source.number, guest_phone = '5504' || lpad(source.number::text, 9, '0'),
  occasion_note = null, message = '', status_note = ''
  from (select id, row_number() over (order by created_at, id) as number from public.visit_requests) source
  where source.id = target.id;

update public.advance_orders target set
  customer_name = 'Cliente ' || source.number,
  guest_email = case when target.guest_email is null then null else 'pedido-' || source.number || '@exemplo.invalid' end,
  notes = ''
  from (select id, row_number() over (order by created_at, id) as number from public.advance_orders) source
  where source.id = target.id;
update public.advance_order_items set note = '';

update public.campaign_leads target set
  name = 'Interessado ' || source.number, phone = '5505' || lpad(source.number::text, 9, '0'),
  email_key = 'lead-' || source.number || '@exemplo.invalid'
  from (select id, row_number() over (order by created_at, id) as number from public.campaign_leads) source
  where source.id = target.id;

update public.security_deposit_acceptances set
  guest_name = 'Hóspede', guest_email = null, guest_phone = '', guest_document_last_digits = null,
  ip = null, user_agent = null, message_id = null;

update public.marketing_attributions set gclid = null, gbraid = null, wbraid = null, fbclid = null, ctwa_clid = null;

update customer.customers target set
  name = 'Cliente ' || source.number,
  email = case when target.email is null then null else 'cliente-' || source.number || '@exemplo.invalid' end,
  birth_date = null, attributes = '{}'::jsonb
  from (select id, row_number() over (order by created_at, id) as number from customer.customers) source
  where source.id = target.id;
update customer.customer_phones target set number = '5506' || lpad(source.number::text, 9, '0')
  from (select id, row_number() over (order by created_at, id) as number from customer.customer_phones) source
  where source.id = target.id;
delete from customer.customer_documents;
delete from customer.customer_addresses;

update coupons.leads target set
  name = 'Interessado ' || source.number,
  phone = case when target.phone is null then null else '5507' || lpad(source.number::text, 9, '0') end,
  email = case when target.email is null then null else 'cupom-' || source.number || '@exemplo.invalid' end,
  customer_ref = null
  from (select id, row_number() over (order by created_at, id) as number from coupons.leads) source
  where source.id = target.id;
update coupons.redemptions set customer_ref = null;

update payment.charges set
  payer_name = null, payer_email = null, pix_copy_paste = null, pix_qr_code_base64 = null, pix_ticket_url = null,
  payment_url = null, boleto_url = null, boleto_identification_field = null, boleto_bar_code = null,
  receipt_object_key = null;
update payment.payment_events set customer_email = null, customer_ref = null;
update payment.subscriptions set customer_email = null, customer_name = null, customer_ref = null;

-- Community posts sent by guests keep the text the site shows, without who sent them.
update content.posts set author_account_id = null, author_display_name = 'Hóspede' where origin = 'community';

-- People of the team keep name and e-mail (so the panel shows who did what); the password is staging's, put back
-- after this file. Any other account is a guest and becomes fictional.
update "user".users set password_hash = null, failed_login_attempts = 0, locked_until = null, lock_level = 0,
  last_failed_login_at = null, phone = null, phone_verified_at = null;
update "user".users target set
  name = 'Hóspede ' || source.number, email = 'conta-' || source.number || '@exemplo.invalid', external_id = null
  from (select id, row_number() over (order by created_at, id) as number from "user".users where audience <> 'staff') source
  where source.id = target.id;
