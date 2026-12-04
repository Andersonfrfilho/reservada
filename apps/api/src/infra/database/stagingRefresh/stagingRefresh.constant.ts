// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
export const STAGING_ENVIRONMENT_NAME = 'staging';

// Created and dropped only by the refresh, on the staging Postgres: the production copy is cleaned here before it moves.
export const SOURCE_DATABASE_NAME = 'staging_refresh_source';

export const BACKUP_DATABASE_NAME = 'app';

export const STAFF_AUDIENCE = 'staff';

// Tables whose rows carry sealed credentials: production's are dropped by the sanitizer and staging's come back.
export const STAGING_SECRET_TABLES = [
  'public.company_payment_connections',
  'public.channel_connections',
  'public.company_certificates',
  'public.evolution_lines',
] as const;

// Columns that name a file in the files bucket once the copy is clean: only these objects travel.
export const OBJECT_KEY_QUERIES = [
  'select object_key as key from public.product_images where object_key is not null',
  'select object_key as key from public.whatsapp_media_objects where object_key is not null',
  'select term_object_key as key from public.security_deposit_acceptances where term_object_key is not null',
  'select image_storage_key as key from catalog.products where image_storage_key is not null',
  'select storage_key as key from content.community_images where storage_key is not null',
  'select avatar_key as key from "user".users where avatar_key is not null',
] as const;
