-- Epigraphi DZ / Supabase migration 001
-- Core identity, research workspace, epigraphic field records and AI history.
-- Apply only to the dedicated new Supabase project after reviewing this file.
-- Does not import or delete Firebase data. Billing is intentionally a later migration.

begin;

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text check (char_length(full_name) <= 120),
  institution text check (char_length(institution) <= 200),
  avatar_url text check (char_length(avatar_url) <= 1000),
  preferred_language text not null default 'ar' check (preferred_language in ('ar','fr','en')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('admin','reviewer','researcher')),
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);

create or replace function public.has_role(required_role text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = (select auth.uid()) and role = required_role
  );
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = (select auth.uid()) and role in ('admin','reviewer')
  );
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.research_folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  description text check (char_length(description) <= 500),
  color text check (char_length(color) <= 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.scans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  folder_id uuid references public.research_folders(id) on delete set null,
  title text check (char_length(title) <= 200),
  script_type text check (char_length(script_type) <= 100),
  fragment_id text check (char_length(fragment_id) <= 128),
  region text check (char_length(region) <= 200),
  site text check (char_length(site) <= 200),
  confidence numeric check (confidence is null or confidence between 0 and 1),
  image_path text,
  enhanced_image_path text,
  analysis jsonb not null default '{}'::jsonb,
  notes text check (char_length(notes) <= 8000),
  tags jsonb not null default '[]'::jsonb,
  manual_transcription text check (char_length(manual_transcription) <= 8000),
  ocr_versions jsonb not null default '[]'::jsonb,
  enhanced_settings jsonb not null default '{}'::jsonb,
  analysis_status text check (analysis_status is null or char_length(analysis_status) <= 40),
  source_reliability text check (source_reliability is null or char_length(source_reliability) <= 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.comparison_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_request_id text,
  title text not null check (char_length(title) between 1 and 200),
  description text check (char_length(description) <= 2000),
  language text not null default 'ar' check (language in ('ar','fr','en')),
  items jsonb not null default '[]'::jsonb,
  visual_settings jsonb not null default '{}'::jsonb,
  letter_annotations jsonb not null default '[]'::jsonb,
  similarity_metrics jsonb not null default '{}'::jsonb,
  confirmed_notes text check (char_length(confirmed_notes) <= 8000),
  hypotheses text check (char_length(hypotheses) <= 8000),
  edcs_links jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, client_request_id)
);

create table if not exists public.field_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_request_id text,
  revision integer not null default 1 check (revision > 0),
  digital_passport_id text unique,
  title text not null check (char_length(title) between 1 and 200),
  description text check (char_length(description) <= 4000),
  site_name text check (char_length(site_name) <= 200),
  site_slug text check (char_length(site_slug) <= 100),
  region text check (char_length(region) <= 200),
  discovery_source text check (char_length(discovery_source) <= 120),
  civilization text check (char_length(civilization) <= 100),
  period_estimate text check (char_length(period_estimate) <= 160),
  script_type text check (char_length(script_type) <= 100),
  language text check (char_length(language) <= 100),
  material text check (char_length(material) <= 120),
  surface_state text check (char_length(surface_state) <= 200),
  inscription_orientation text check (char_length(inscription_orientation) <= 120),
  researcher_notes text check (char_length(researcher_notes) <= 8000),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  gps_accuracy_meters double precision,
  captured_at text,
  coordinate_status text not null check (coordinate_status in ('gps_estimated','human_reviewed','site_approximate')),
  primary_photo_path text,
  perceptual_hash text check (perceptual_hash is null or char_length(perceptual_hash) <= 64),
  photo_count integer not null default 0 check (photo_count >= 0),
  extracted_text_hint text check (char_length(extracted_text_hint) <= 4000),
  legacy_id_hint text check (char_length(legacy_id_hint) <= 120),
  review_status text not null default 'draft' check (review_status in ('draft','submitted','under_review','needs_more_info','accepted','rejected')),
  visibility text not null default 'private' check (visibility in ('private','public')),
  verification_label text not null default 'pending_verification' check (verification_label in ('pending_verification','accepted_field_discovery','verified')),
  review_reason text check (char_length(review_reason) <= 1000),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  linked_existing_id text,
  linked_scan_id uuid references public.scans(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, client_request_id),
  check (visibility <> 'public' or review_status = 'accepted')
);

create table if not exists public.field_record_media (
  id uuid primary key default gen_random_uuid(),
  field_record_id uuid not null references public.field_records(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  public_access boolean not null default false,
  role text not null check (role in ('overview','closeup','raking_light','scale','video_poster')),
  storage_path text not null,
  mime_type text not null check (char_length(mime_type) <= 80),
  width integer check (width is null or width > 0),
  height integer check (height is null or height > 0),
  perceptual_hash text check (perceptual_hash is null or char_length(perceptual_hash) <= 64),
  caption text check (char_length(caption) <= 300),
  captured_at text,
  created_at timestamptz not null default now()
);

create table if not exists public.field_record_notes (
  id uuid primary key default gen_random_uuid(),
  field_record_id uuid not null references public.field_records(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  note text not null check (char_length(note) <= 8000),
  created_at timestamptz not null default now()
);

create table if not exists public.field_review_history (
  id uuid primary key default gen_random_uuid(),
  field_record_id uuid not null references public.field_records(id) on delete cascade,
  reviewer_id uuid not null references auth.users(id),
  previous_status text,
  new_status text not null,
  reason text check (char_length(reason) <= 1000),
  created_at timestamptz not null default now()
);

create table if not exists public.site_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  site_slug text not null check (char_length(site_slug) <= 100),
  title text not null check (char_length(title) <= 200),
  content text not null check (char_length(content) <= 8000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text check (char_length(title) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user','assistant','system','tool')),
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  operation text not null,
  status text not null,
  client_request_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists scans_user_created_idx on public.scans(user_id, created_at desc);
create index if not exists scans_folder_idx on public.scans(folder_id);
create index if not exists folders_user_created_idx on public.research_folders(user_id, created_at desc);
create index if not exists field_records_owner_idx on public.field_records(user_id, created_at desc);
create index if not exists field_records_public_atlas_idx on public.field_records(site_slug, civilization) where visibility = 'public' and review_status = 'accepted';
create index if not exists ai_conversations_owner_idx on public.ai_conversations(user_id, updated_at desc);
create index if not exists ai_messages_conversation_idx on public.ai_messages(conversation_id, created_at);
create index if not exists ai_usage_user_idx on public.ai_usage_logs(user_id, created_at desc);

do $$
declare t text;
begin
  foreach t in array array['profiles','research_folders','scans','comparison_sessions','field_records','site_notes','ai_conversations'] loop
    execute format('drop trigger if exists set_updated_at on public.%I', t);
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
  end loop;
end $$;

alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.research_folders enable row level security;
alter table public.scans enable row level security;
alter table public.comparison_sessions enable row level security;
alter table public.field_records enable row level security;
alter table public.field_record_media enable row level security;
alter table public.field_record_notes enable row level security;
alter table public.field_review_history enable row level security;
alter table public.site_notes enable row level security;
alter table public.ai_settings enable row level security;
alter table public.ai_conversations enable row level security;
alter table public.ai_messages enable row level security;
alter table public.ai_usage_logs enable row level security;

create policy "profiles_select_own" on public.profiles for select to authenticated using (id = (select auth.uid()) or public.has_role('admin'));
create policy "profiles_insert_own" on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy "profiles_update_own" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "user_roles_read_self_or_admin" on public.user_roles for select to authenticated using (user_id = (select auth.uid()) or public.has_role('admin'));

create policy "folders_owner_all" on public.research_folders for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "scans_owner_all" on public.scans for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "comparisons_owner_all" on public.comparison_sessions for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "field_records_read_owner_staff_or_public" on public.field_records for select to authenticated
using (user_id = (select auth.uid()) or public.is_staff() or (visibility = 'public' and review_status = 'accepted'));
create policy "field_records_insert_owner_draft" on public.field_records for insert to authenticated
with check (user_id = (select auth.uid()) and review_status in ('draft','submitted') and visibility = 'private' and reviewed_by is null and reviewed_at is null);
create policy "field_records_update_owner_private" on public.field_records for update to authenticated
using (user_id = (select auth.uid()) and visibility = 'private' and review_status in ('draft','submitted','needs_more_info'))
with check (user_id = (select auth.uid()) and visibility = 'private' and review_status in ('draft','submitted','needs_more_info'));
create policy "field_records_staff_update" on public.field_records for update to authenticated
using (public.is_staff()) with check (public.is_staff());
create policy "field_records_owner_delete_private" on public.field_records for delete to authenticated
using (user_id = (select auth.uid()) and visibility = 'private' and review_status in ('draft','rejected'));

create policy "field_media_read_owner_or_public" on public.field_record_media for select to authenticated
using (user_id = (select auth.uid()) or (public_access and exists (
  select 1 from public.field_records fr where fr.id = field_record_id and fr.visibility = 'public' and fr.review_status = 'accepted'
)) or public.is_staff());
create policy "field_media_insert_owner" on public.field_record_media for insert to authenticated
with check (user_id = (select auth.uid()) and exists (
  select 1 from public.field_records fr where fr.id = field_record_id and fr.user_id = (select auth.uid())
));
create policy "field_media_update_owner_private" on public.field_record_media for update to authenticated
using (user_id = (select auth.uid()) and exists (
  select 1 from public.field_records fr where fr.id = field_record_id and fr.user_id = (select auth.uid()) and fr.visibility = 'private'
))
with check (user_id = (select auth.uid()));
create policy "field_media_delete_owner" on public.field_record_media for delete to authenticated
using (user_id = (select auth.uid()) or public.has_role('admin'));

create policy "field_notes_owner_or_staff_read" on public.field_record_notes for select to authenticated
using (user_id = (select auth.uid()) or public.is_staff());
create policy "field_notes_owner_insert" on public.field_record_notes for insert to authenticated
with check (user_id = (select auth.uid()) and exists (
  select 1 from public.field_records fr where fr.id = field_record_id and fr.user_id = (select auth.uid())
));
create policy "field_notes_owner_delete" on public.field_record_notes for delete to authenticated
using (user_id = (select auth.uid()));

create policy "review_history_staff_read" on public.field_review_history for select to authenticated using (public.is_staff());
create policy "review_history_staff_insert" on public.field_review_history for insert to authenticated
with check (public.is_staff() and reviewer_id = (select auth.uid()));
-- No update/delete policies: review history is append-only.

create policy "site_notes_owner_all" on public.site_notes for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "ai_settings_authenticated_read" on public.ai_settings for select to authenticated using (true);
create policy "ai_settings_admin_write" on public.ai_settings for all to authenticated
using (public.has_role('admin')) with check (public.has_role('admin'));

create policy "ai_conversations_owner_all" on public.ai_conversations for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "ai_messages_owner_read_insert" on public.ai_messages for select to authenticated using (user_id = (select auth.uid()));
create policy "ai_messages_owner_insert" on public.ai_messages for insert to authenticated
with check (user_id = (select auth.uid()) and exists (
  select 1 from public.ai_conversations c where c.id = conversation_id and c.user_id = (select auth.uid())
));
create policy "ai_usage_owner_read" on public.ai_usage_logs for select to authenticated using (user_id = (select auth.uid()) or public.has_role('admin'));
-- AI usage log writes are reserved for the trusted server (service role).

-- Create private storage buckets. Actual object policies are scoped to the signed-in user's UUID folder.
insert into storage.buckets (id, name, public, file_size_limit)
values
  ('inscription-scans','inscription-scans',false, 20971520),
  ('field-media','field-media',false, 20971520),
  ('community-media','community-media',false, 20971520),
  ('avatars','avatars',true, 5242880)
on conflict (id) do nothing;

create policy "scan_objects_owner_read" on storage.objects for select to authenticated
using (bucket_id = 'inscription-scans' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "scan_objects_owner_insert" on storage.objects for insert to authenticated
with check (bucket_id = 'inscription-scans' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "scan_objects_owner_update" on storage.objects for update to authenticated
using (bucket_id = 'inscription-scans' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'inscription-scans' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "scan_objects_owner_delete" on storage.objects for delete to authenticated
using (bucket_id = 'inscription-scans' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "field_objects_owner_read" on storage.objects for select to authenticated
using (bucket_id = 'field-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "field_objects_owner_insert" on storage.objects for insert to authenticated
with check (bucket_id = 'field-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "field_objects_owner_update" on storage.objects for update to authenticated
using (bucket_id = 'field-media' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'field-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "field_objects_owner_delete" on storage.objects for delete to authenticated
using (bucket_id = 'field-media' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "community_objects_authenticated_read" on storage.objects for select to authenticated using (bucket_id = 'community-media');
create policy "community_objects_owner_insert" on storage.objects for insert to authenticated
with check (bucket_id = 'community-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "community_objects_owner_delete" on storage.objects for delete to authenticated
using (bucket_id = 'community-media' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "avatars_public_read" on storage.objects for select using (bucket_id = 'avatars');
create policy "avatars_owner_insert" on storage.objects for insert to authenticated
with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars_owner_update" on storage.objects for update to authenticated
using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

commit;
