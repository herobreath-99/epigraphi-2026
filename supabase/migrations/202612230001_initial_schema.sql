-- Epigraphi DZ — Clean First-Launch Supabase PostgreSQL Schema (Path B: New Project)
-- Zero legacy Firebase UID mapping tables; native UUID FK references to auth.users(id).
-- Excludes removed AI Restoration Lab tables (restoration_projects*).
-- Locks Chargily Pay V2 strictly to TEST MODE at the database constraint level.

create extension if not exists pgcrypto;

-- ───────────────────────── Enums ─────────────────────────
do $$ begin
  create type public.app_role as enum ('admin', 'reviewer', 'researcher');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.coordinate_status as enum ('gps_estimated', 'human_reviewed', 'site_approximate');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.field_review_status as enum ('draft', 'submitted', 'under_review', 'needs_more_info', 'accepted', 'rejected');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.record_visibility as enum ('private', 'public');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.verification_label as enum ('pending_verification', 'accepted_field_discovery', 'verified');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.billing_cycle as enum ('monthly', 'annual');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.subscription_status as enum ('ACTIVE', 'EXPIRED', 'SCHEDULED', 'CANCELLED');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_order_status as enum ('PENDING', 'PAID', 'FAILED', 'CANCELLED', 'EXPIRED', 'REFUNDED');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.free_trial_status as enum ('FREE_TRIAL_AVAILABLE', 'FREE_TRIAL_PROCESSING', 'FREE_TRIAL_USED', 'FREE_TRIAL_FAILED');
exception when duplicate_object then null; end $$;

-- ───────────────────────── Utility Trigger ─────────────────────────
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ───────────────────────── 1. Identity & RBAC ─────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text check (char_length(full_name) <= 120),
  institution text check (char_length(institution) <= 200),
  email text check (char_length(email) <= 254),
  avatar_url text check (char_length(avatar_url) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create table if not exists public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  granted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);

-- Automatically provision researcher profile & role on new Supabase Auth user
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, avatar_url)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), nullif(trim(new.raw_user_meta_data ->> 'name'), ''), split_part(coalesce(new.email, ''), '@', 1)),
    new.email,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture', '')), '')
  )
  on conflict (id) do nothing;

  insert into public.user_roles (user_id, role)
  values (new.id, 'researcher')
  on conflict (user_id, role) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ───────────────────────── 2. Epigraphy & Field Research ─────────────────────────
create table if not exists public.research_folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  description text check (char_length(description) <= 500),
  color text check (char_length(color) <= 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_research_folders_user on public.research_folders(user_id, created_at desc);

create table if not exists public.scans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  folder_id uuid references public.research_folders(id) on delete set null,
  title text check (char_length(title) <= 200),
  script_type text check (char_length(script_type) <= 100),
  fragment_id text check (char_length(fragment_id) <= 128),
  region text check (char_length(region) <= 200),
  site text check (char_length(site) <= 200),
  confidence double precision,
  image_path text check (char_length(image_path) <= 500),
  enhanced_image_path text check (char_length(enhanced_image_path) <= 500),
  analysis jsonb not null default '{}'::jsonb,
  notes text check (char_length(notes) <= 8000),
  tags text[] not null default '{}',
  manual_transcription text check (char_length(manual_transcription) <= 8000),
  ocr_versions jsonb not null default '[]'::jsonb,
  enhanced_settings jsonb not null default '{}'::jsonb,
  analysis_status text check (char_length(analysis_status) <= 40),
  source_reliability text check (char_length(source_reliability) <= 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_scans_user on public.scans(user_id, created_at desc);
create index if not exists idx_scans_folder on public.scans(folder_id);

create table if not exists public.comparison_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_request_id text check (char_length(client_request_id) <= 128),
  title text not null check (char_length(title) between 1 and 200),
  description text check (char_length(description) <= 2000),
  language text not null check (language in ('ar', 'fr', 'en')),
  items jsonb not null default '[]'::jsonb,
  visual_settings jsonb not null default '{}'::jsonb,
  letter_annotations jsonb not null default '[]'::jsonb,
  similarity_metrics jsonb not null default '{}'::jsonb,
  confirmed_notes text check (char_length(confirmed_notes) <= 8000),
  hypotheses text check (char_length(hypotheses) <= 8000),
  edcs_links jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_comparison_sessions_user on public.comparison_sessions(user_id, updated_at desc);

create table if not exists public.field_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_request_id text check (char_length(client_request_id) <= 128),
  revision integer not null default 1 check (revision >= 1),
  digital_passport_id text check (char_length(digital_passport_id) <= 64),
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
  latitude double precision not null,
  longitude double precision not null,
  gps_accuracy_meters double precision,
  captured_at text check (char_length(captured_at) <= 64),
  coordinate_status public.coordinate_status not null default 'gps_estimated',
  primary_photo_path text check (char_length(primary_photo_path) <= 500),
  perceptual_hash text check (char_length(perceptual_hash) <= 64),
  photo_count integer not null default 0 check (photo_count between 0 and 50),
  extracted_text_hint text check (char_length(extracted_text_hint) <= 4000),
  legacy_id_hint text check (char_length(legacy_id_hint) <= 120),
  review_status public.field_review_status not null default 'draft',
  visibility public.record_visibility not null default 'private',
  verification_label public.verification_label not null default 'pending_verification',
  review_reason text check (char_length(review_reason) <= 1000),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  linked_existing_id text check (char_length(linked_existing_id) <= 128),
  linked_scan_id uuid references public.scans(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_field_records_user on public.field_records(user_id, created_at desc);
create index if not exists idx_field_records_visibility on public.field_records(visibility, review_status);
create index if not exists idx_field_records_site on public.field_records(site_slug);

create table if not exists public.field_record_media (
  id uuid primary key default gen_random_uuid(),
  record_id uuid not null references public.field_records(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  public_access boolean not null default false,
  role text not null check (role in ('overview', 'closeup', 'raking_light', 'scale', 'video_poster')),
  mime_type text not null check (char_length(mime_type) <= 80),
  width integer,
  height integer,
  perceptual_hash text check (char_length(perceptual_hash) <= 64),
  storage_path text not null check (char_length(storage_path) <= 500),
  caption text check (char_length(caption) <= 300),
  captured_at text check (char_length(captured_at) <= 64),
  created_at timestamptz not null default now()
);
create index if not exists idx_field_media_record on public.field_record_media(record_id);

create table if not exists public.field_record_notes (
  id uuid primary key default gen_random_uuid(),
  record_id uuid not null references public.field_records(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (category in ('physical', 'preservation', 'fractures', 'visible_letters', 'illegible_zones', 'lighting', 'capture_difficulty', 'general')),
  content text not null check (char_length(content) between 1 and 4000),
  author_name text check (char_length(author_name) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_field_notes_record on public.field_record_notes(record_id);

create table if not exists public.field_review_history (
  id uuid primary key default gen_random_uuid(),
  record_id uuid not null references public.field_records(id) on delete cascade,
  record_owner_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid not null references auth.users(id) on delete set null,
  from_status text not null check (char_length(from_status) <= 40),
  to_status text not null check (char_length(to_status) <= 40),
  reason text check (char_length(reason) <= 1000),
  linked_existing_id text check (char_length(linked_existing_id) <= 128),
  created_at timestamptz not null default now()
);
create index if not exists idx_field_review_history_record on public.field_review_history(record_id, created_at desc);

create table if not exists public.site_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  site_slug text not null check (char_length(site_slug) between 1 and 100),
  author_name text check (char_length(author_name) <= 120),
  content text not null check (char_length(content) between 2 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_site_notes_slug on public.site_notes(site_slug, created_at desc);

-- ───────────────────────── 3. Epigraphi AI ─────────────────────────
create table if not exists public.ai_settings (
  id text primary key check (id = 'global'),
  enabled boolean not null default true,
  default_model text not null default 'gemini-4-hydrogen' check (char_length(default_model) <= 80),
  max_response_mode text not null default 'balanced' check (max_response_mode in ('concise', 'balanced', 'scholarly_detailed')),
  free_chat_enabled boolean not null default true,
  tool_credit_cost integer not null default 0 check (tool_credit_cost between 0 and 10),
  daily_free_limit_per_user integer not null default 80 check (daily_free_limit_per_user between 1 and 500),
  enable_local_rag boolean not null default true,
  enable_edcs_rag boolean not null default true,
  enable_community_rag boolean not null default true,
  show_beta_banner boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  tool_mode text not null default 'chat' check (char_length(tool_mode) <= 64),
  language text not null default 'ar' check (language in ('ar', 'fr', 'en')),
  active_context jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_ai_conversations_user on public.ai_conversations(user_id, updated_at desc);

create table if not exists public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) <= 20000),
  meta jsonb not null default '{}'::jsonb,
  saved boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_ai_messages_conv on public.ai_messages(conversation_id, created_at asc);

create table if not exists public.ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_request_id text not null check (char_length(client_request_id) between 4 and 128),
  tool text not null check (char_length(tool) between 1 and 64),
  model text not null check (char_length(model) between 1 and 80),
  language text not null check (language in ('ar', 'fr', 'en')),
  credits_charged integer not null default 0 check (credits_charged between 0 and 10),
  status text not null check (status in ('success', 'error', 'refunded')),
  error_message text check (char_length(error_message) <= 500),
  source_count integer not null default 0 check (source_count between 0 and 50),
  created_at timestamptz not null default now()
);
create index if not exists idx_ai_usage_logs_user on public.ai_usage_logs(user_id, created_at desc);

-- ───────────────────────── 4. Scientific Community & Governance ─────────────────────────
create table if not exists public.community_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 80),
  avatar_url text check (char_length(avatar_url) <= 1000),
  bio text check (char_length(bio) <= 1500),
  institution text check (char_length(institution) <= 180),
  specializations text[] not null default '{}',
  languages text[] not null default '{}',
  interests text[] not null default '{}',
  verified_researcher boolean not null default false,
  verified_badge_note text check (char_length(verified_badge_note) <= 200),
  show_bio boolean not null default true,
  show_institution boolean not null default true,
  show_activity boolean not null default true,
  show_public_passports boolean not null default true,
  account_status text not null default 'active' check (account_status in ('active', 'warned', 'suspended')),
  suspension_reason text check (char_length(suspension_reason) <= 400),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.community_groups (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references auth.users(id) on delete cascade,
  creator_name text not null check (char_length(creator_name) between 1 and 100),
  name text not null check (char_length(name) between 2 and 140),
  description text not null check (char_length(description) between 2 and 2000),
  topic_category text not null check (char_length(topic_category) between 1 and 80),
  visibility text not null default 'public' check (visibility in ('public', 'private', 'approval')),
  status text not null default 'active' check (status in ('active', 'archived')),
  member_ids uuid[] not null default '{}',
  moderator_ids uuid[] not null default '{}',
  member_count integer not null default 1 check (member_count >= 1),
  shared_references jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.community_group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.community_groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  user_name text not null check (char_length(user_name) between 1 and 100),
  role text not null default 'member' check (role in ('owner', 'moderator', 'member')),
  status text not null default 'pending' check (status in ('active', 'pending', 'invited', 'rejected', 'removed')),
  invited_by uuid references auth.users(id) on delete set null,
  request_message text check (char_length(request_message) <= 400),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (group_id, user_id)
);

create table if not exists public.community_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null check (char_length(author_name) between 1 and 100),
  author_avatar text check (char_length(author_avatar) <= 1000),
  author_verified_snapshot boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published', 'hidden', 'removed')),
  kind text not null check (kind in ('publication', 'discussion', 'question')),
  category text not null check (category in (
    'inscription_reading', 'translation', 'historical_analysis',
    'archaeological_discovery', 'inscription_comparison',
    'research_question', 'scientific_review', 'study_article'
  )),
  group_id uuid references public.community_groups(id) on delete set null,
  title text not null check (char_length(title) between 2 and 200),
  body text not null check (char_length(body) between 2 and 12000),
  epigraphic_excerpt text check (char_length(epigraphic_excerpt) <= 4000),
  references_json jsonb not null default '[]'::jsonb,
  tags text[] not null default '{}',
  media_urls text[] not null default '{}',
  linked_record_type text check (linked_record_type in ('scan', 'field_record', 'passport', 'site')),
  linked_record_id text check (char_length(linked_record_id) <= 128),
  linked_passport_snapshot jsonb,
  peer_review_requested boolean not null default false,
  comment_count integer not null default 0 check (comment_count >= 0),
  reaction_count integer not null default 0 check (reaction_count >= 0),
  moderation_reason text check (char_length(moderation_reason) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_community_posts_status on public.community_posts(status, created_at desc);

create table if not exists public.community_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts(id) on delete cascade,
  parent_comment_id uuid references public.community_comments(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null check (char_length(author_name) between 1 and 100),
  author_avatar text check (char_length(author_avatar) <= 1000),
  body text not null check (char_length(body) between 1 and 4000),
  epigraphic_excerpt text check (char_length(epigraphic_excerpt) <= 2000),
  linked_passport_snapshot jsonb,
  status text not null default 'published' check (status in ('published', 'hidden', 'removed')),
  moderation_reason text check (char_length(moderation_reason) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_community_comments_post on public.community_comments(post_id, created_at asc);

create table if not exists public.community_reactions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('helpful', 'insightful', 'needs_source', 'methodological')),
  created_at timestamptz not null default now(),
  unique (post_id, user_id, type)
);

create table if not exists public.community_saves (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.community_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (post_id, user_id)
);

create table if not exists public.peer_review_requests (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null check (char_length(author_name) between 1 and 100),
  title text not null check (char_length(title) between 2 and 200),
  linked_scan_id uuid references public.scans(id) on delete set null,
  linked_post_id uuid references public.community_posts(id) on delete set null,
  source_text text not null check (char_length(source_text) between 1 and 4000),
  proposed_reading text not null check (char_length(proposed_reading) between 1 and 4000),
  proposed_translation text check (char_length(proposed_translation) <= 4000),
  historical_context text check (char_length(historical_context) <= 4000),
  sources jsonb not null default '[]'::jsonb,
  notes text check (char_length(notes) <= 2000),
  status text not null default 'open' check (status in ('open', 'in_review', 'revisions_suggested', 'closed')),
  accepted_revision_history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.peer_review_comments (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.peer_review_requests(id) on delete cascade,
  reviewer_id uuid not null references auth.users(id) on delete cascade,
  reviewer_name text not null check (char_length(reviewer_name) between 1 and 100),
  suggested_reading text check (char_length(suggested_reading) <= 4000),
  suggested_translation text check (char_length(suggested_translation) <= 4000),
  methodological_notes text not null check (char_length(methodological_notes) between 2 and 4000),
  verdict text not null check (verdict in ('comment', 'suggest_revision', 'endorse_sources', 'needs_more_evidence')),
  status text not null default 'open' check (status in ('open', 'accepted_by_author', 'declined_by_author')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  actor_name text check (char_length(actor_name) <= 100),
  type text not null check (type in ('comment', 'reply', 'group_invite', 'group_approved', 'peer_review_request', 'peer_review_comment', 'mention', 'reaction', 'moderation')),
  title text not null check (char_length(title) between 1 and 180),
  body text not null check (char_length(body) between 1 and 500),
  target_path text check (char_length(target_path) <= 240),
  dedup_key text check (char_length(dedup_key) <= 160),
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_user_notifications_recipient on public.user_notifications(recipient_id, created_at desc);

create table if not exists public.community_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('post', 'comment', 'user', 'group')),
  target_id text not null check (char_length(target_id) <= 128),
  target_owner_id uuid references auth.users(id) on delete set null,
  reason text not null check (reason in ('spam', 'misinformation', 'copyright', 'suspicious_link', 'harassment', 'other')),
  details text check (char_length(details) <= 1500),
  status text not null default 'open' check (status in ('open', 'resolved_action', 'dismissed')),
  resolved_by uuid references auth.users(id) on delete set null,
  resolution_note text check (char_length(resolution_note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.community_moderation_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id) on delete set null,
  action text not null check (action in ('hide_post', 'remove_post', 'hide_comment', 'warn_user', 'suspend_user', 'restore', 'verify_researcher', 'unverify_researcher', 'dismiss_report')),
  target_type text not null check (char_length(target_type) between 1 and 40),
  target_id text not null check (char_length(target_id) <= 128),
  reason text not null check (char_length(reason) between 2 and 600),
  report_id uuid references public.community_reports(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.launch_audit_snapshots (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id) on delete set null,
  decision text not null check (decision in ('ready', 'ready_with_limitations', 'not_ready')),
  summary_note text not null check (char_length(summary_note) between 4 and 1500),
  checks jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- ───────────────────────── 5. Phase 10 Billing & Credits (Replaces Render SQLite) ─────────────────────────
create table if not exists public.subscription_settings (
  id text primary key check (id = 'global'),
  trial_enabled boolean not null default true,
  trial_translation_count integer not null default 1 check (trial_translation_count between 0 and 10),
  chargily_mode text not null default 'TEST' check (chargily_mode = 'TEST'),
  chargily_live_enabled boolean not null default false check (chargily_live_enabled = false),
  live_payment_activation_approved boolean not null default false check (live_payment_activation_approved = false),
  subscription_system_enabled boolean not null default true,
  updated_by text,
  updated_at timestamptz not null default now()
);

create table if not exists public.subscription_plans (
  id text primary key,
  slug text not null unique,
  name_ar text not null,
  name_fr text not null,
  name_en text not null,
  description_ar text not null,
  description_fr text not null,
  description_en text not null,
  monthly_price_dzd integer not null check (monthly_price_dzd >= 0),
  annual_price_dzd integer not null check (annual_price_dzd >= 0),
  monthly_quota integer not null check (monthly_quota >= 1),
  annual_monthly_quota integer not null check (annual_monthly_quota >= 1),
  features_ar_json jsonb not null default '[]'::jsonb,
  features_fr_json jsonb not null default '[]'::jsonb,
  features_en_json jsonb not null default '[]'::jsonb,
  advanced_policy_json jsonb not null default '{}'::jsonb,
  is_featured boolean not null default false,
  badge_ar text not null default '',
  badge_fr text not null default '',
  badge_en text not null default '',
  is_active boolean not null default true,
  display_order integer not null default 0,
  pricing_configured_by_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.credit_packages (
  id text primary key,
  slug text not null unique,
  name_ar text not null,
  name_fr text not null,
  name_en text not null,
  description_ar text not null,
  description_fr text not null,
  description_en text not null,
  credits_amount integer not null check (credits_amount >= 1),
  price_dzd integer not null check (price_dzd >= 1),
  expires_after_days integer check (expires_after_days is null or expires_after_days >= 1),
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.free_trial_usage (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status public.free_trial_status not null default 'FREE_TRIAL_AVAILABLE',
  attempts_count integer not null default 0 check (attempts_count >= 0),
  used_scan_id text,
  used_at timestamptz,
  last_error text,
  updated_at timestamptz not null default now()
);

create table if not exists public.user_subscriptions (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id text not null references public.subscription_plans(id),
  plan_slug text not null,
  plan_name_ar text not null,
  plan_name_fr text not null,
  plan_name_en text not null,
  billing_cycle public.billing_cycle not null,
  status public.subscription_status not null,
  starts_at timestamptz not null,
  expires_at timestamptz not null,
  monthly_quota integer not null check (monthly_quota >= 1),
  auto_renew boolean not null default false,
  next_subscription_id text,
  payment_order_id text,
  activated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_user_subscriptions_user on public.user_subscriptions(user_id, created_at desc);

create table if not exists public.subscription_periods (
  id text primary key,
  subscription_id text not null references public.user_subscriptions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  period_index integer not null check (period_index >= 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  quota_total integer not null check (quota_total >= 0),
  quota_used integer not null default 0 check (quota_used >= 0),
  quota_remaining integer not null check (quota_remaining >= 0),
  rollover_allowed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (subscription_id, period_index)
);
create index if not exists idx_subscription_periods_user on public.subscription_periods(user_id, starts_at desc);

create table if not exists public.credit_wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  purchased_balance integer not null default 0 check (purchased_balance >= 0),
  promo_balance integer not null default 0 check (promo_balance >= 0),
  frozen_purchased_balance integer not null default 0 check (frozen_purchased_balance >= 0),
  total_purchased integer not null default 0 check (total_purchased >= 0),
  total_promo_granted integer not null default 0 check (total_promo_granted >= 0),
  total_spent integer not null default 0 check (total_spent >= 0),
  currency text not null default 'CREDITS' check (currency = 'CREDITS'),
  updated_at timestamptz not null default now()
);

create table if not exists public.credit_transactions (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null,
  amount_delta integer not null,
  balance_after integer not null check (balance_after >= 0),
  source_kind text not null,
  reference_id text,
  description text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_credit_tx_user on public.credit_transactions(user_id, created_at desc);

create table if not exists public.payment_orders (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  order_type text not null check (order_type in ('subscription', 'credits')),
  plan_id text references public.subscription_plans(id),
  billing_cycle public.billing_cycle,
  credit_package_id text references public.credit_packages(id),
  amount_dzd integer not null check (amount_dzd >= 0),
  currency text not null default 'DZD',
  status public.payment_order_status not null default 'PENDING',
  provider text not null default 'chargily',
  provider_mode text not null default 'TEST' check (provider_mode = 'TEST'),
  chargily_checkout_id text unique,
  checkout_url text,
  metadata_json jsonb not null default '{}'::jsonb,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_payment_orders_user on public.payment_orders(user_id, created_at desc);

create table if not exists public.payment_events (
  id text primary key,
  event_id text not null unique,
  provider text not null default 'chargily',
  event_type text not null,
  order_id text references public.payment_orders(id) on delete set null,
  chargily_checkout_id text,
  signature_valid boolean not null,
  livemode boolean not null default false,
  amount_dzd integer,
  currency text,
  payload_json jsonb not null,
  processed boolean not null default false,
  processing_error text,
  created_at timestamptz not null default now()
);

create table if not exists public.translation_reservations (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  entitlement_source text not null check (entitlement_source in ('subscription_period', 'purchased_credits', 'free_trial')),
  subscription_id text references public.user_subscriptions(id) on delete set null,
  period_id text references public.subscription_periods(id) on delete set null,
  scan_reference text,
  status text not null check (status in ('RESERVED', 'CONFIRMED', 'REFUNDED')),
  error_message text,
  result_snapshot jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_translation_res_user on public.translation_reservations(user_id, created_at desc);

create table if not exists public.subscription_audit_logs (
  id text primary key,
  actor_id text not null,
  actor_email text,
  target_user_id text,
  action text not null,
  entity_type text not null,
  entity_id text not null,
  details_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.billing_notifications (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null,
  title text not null,
  body text not null,
  target_path text not null default '/my-subscription',
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_billing_notif_user on public.billing_notifications(user_id, created_at desc);
