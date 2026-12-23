-- Epigraphi DZ — Row-Level Security (RLS), Privilege Triggers & Storage Buckets
-- Default-deny posture across every table. Billing/audit/event tables are server-only for writes.

-- ───────────────────────── Security Helper Functions ─────────────────────────
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = auth.uid()
      and role = 'admin'
  );
$$;

create or replace function public.is_email_verified()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from auth.users
    where id = auth.uid()
      and email_confirmed_at is not null
  );
$$;

-- Defense-in-depth triggers preventing non-admins from escalating privileged fields
create or replace function public.protect_community_profile_admin_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() and current_setting('role', true) <> 'service_role' then
    new.verified_researcher := old.verified_researcher;
    new.verified_badge_note := old.verified_badge_note;
    new.account_status := old.account_status;
    new.suspension_reason := old.suspension_reason;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_protect_community_profile on public.community_profiles;
create trigger trg_protect_community_profile
  before update on public.community_profiles
  for each row execute function public.protect_community_profile_admin_fields();

create or replace function public.protect_field_record_review_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() and current_setting('role', true) <> 'service_role' then
    new.review_status := case
      when old.review_status in ('draft', 'needs_more_info') and new.review_status in ('draft', 'submitted')
        then new.review_status
      else old.review_status
    end;
    new.visibility := old.visibility;
    new.verification_label := old.verification_label;
    new.review_reason := old.review_reason;
    new.reviewed_by := old.reviewed_by;
    new.reviewed_at := old.reviewed_at;
    new.linked_existing_id := old.linked_existing_id;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_protect_field_record on public.field_records;
create trigger trg_protect_field_record
  before update on public.field_records
  for each row execute function public.protect_field_record_review_fields();

-- ───────────────────────── Enable RLS Everywhere ─────────────────────────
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
alter table public.community_profiles enable row level security;
alter table public.community_groups enable row level security;
alter table public.community_group_members enable row level security;
alter table public.community_posts enable row level security;
alter table public.community_comments enable row level security;
alter table public.community_reactions enable row level security;
alter table public.community_saves enable row level security;
alter table public.peer_review_requests enable row level security;
alter table public.peer_review_comments enable row level security;
alter table public.user_notifications enable row level security;
alter table public.community_reports enable row level security;
alter table public.community_moderation_logs enable row level security;
alter table public.launch_audit_snapshots enable row level security;
alter table public.subscription_settings enable row level security;
alter table public.subscription_plans enable row level security;
alter table public.credit_packages enable row level security;
alter table public.free_trial_usage enable row level security;
alter table public.user_subscriptions enable row level security;
alter table public.subscription_periods enable row level security;
alter table public.credit_wallets enable row level security;
alter table public.credit_transactions enable row level security;
alter table public.payment_orders enable row level security;
alter table public.payment_events enable row level security;
alter table public.translation_reservations enable row level security;
alter table public.subscription_audit_logs enable row level security;
alter table public.billing_notifications enable row level security;

-- ───────────────────────── Identity & RBAC Policies ─────────────────────────
create policy "profiles_select_own" on public.profiles
  for select to authenticated using (id = auth.uid());
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check (id = auth.uid() and public.is_email_verified());
create policy "profiles_update_own" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid() and public.is_email_verified());

create policy "user_roles_select_own_or_admin" on public.user_roles
  for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy "user_roles_manage_admin" on public.user_roles
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ───────────────────────── Epigraphy & Field Research Policies ─────────────────────────
create policy "folders_owner_all" on public.research_folders
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_email_verified());

create policy "scans_owner_all" on public.scans
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_email_verified());

create policy "comparison_owner_all" on public.comparison_sessions
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_email_verified());

create policy "field_records_select" on public.field_records
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_admin()
    or (visibility = 'public' and review_status = 'accepted')
  );
create policy "field_records_insert_own" on public.field_records
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.is_email_verified()
    and review_status in ('draft', 'submitted')
    and visibility = 'private'
    and verification_label = 'pending_verification'
  );
create policy "field_records_update_owner_or_admin" on public.field_records
  for update to authenticated
  using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());
create policy "field_records_delete_owner_or_admin" on public.field_records
  for delete to authenticated
  using ((user_id = auth.uid() and review_status = 'draft') or public.is_admin());

create policy "field_media_select" on public.field_record_media
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_admin()
    or exists (
      select 1 from public.field_records r
      where r.id = record_id and r.visibility = 'public' and r.review_status = 'accepted'
    )
  );
create policy "field_media_insert_own" on public.field_record_media
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_email_verified());
create policy "field_media_delete_own_or_admin" on public.field_record_media
  for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

create policy "field_notes_select" on public.field_record_notes
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_admin()
    or exists (
      select 1 from public.field_records r
      where r.id = record_id and r.visibility = 'public' and r.review_status = 'accepted'
    )
  );
create policy "field_notes_write_own" on public.field_record_notes
  for insert to authenticated with check (user_id = auth.uid() and public.is_email_verified());
create policy "field_notes_update_own" on public.field_record_notes
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "field_notes_delete_own" on public.field_record_notes
  for delete to authenticated using (user_id = auth.uid() or public.is_admin());

create policy "field_review_history_select" on public.field_review_history
  for select to authenticated using (record_owner_id = auth.uid() or public.is_admin());
create policy "field_review_history_insert" on public.field_review_history
  for insert to authenticated with check (actor_id = auth.uid() and (record_owner_id = auth.uid() or public.is_admin()));

create policy "site_notes_select_auth" on public.site_notes
  for select to authenticated using (true);
create policy "site_notes_insert_own" on public.site_notes
  for insert to authenticated with check (user_id = auth.uid() and public.is_email_verified());
create policy "site_notes_update_own" on public.site_notes
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "site_notes_delete_own_or_admin" on public.site_notes
  for delete to authenticated using (user_id = auth.uid() or public.is_admin());

-- ───────────────────────── Epigraphi AI Policies ─────────────────────────
create policy "ai_settings_select_auth" on public.ai_settings
  for select to authenticated using (true);
create policy "ai_settings_admin_write" on public.ai_settings
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "ai_conversations_owner_all" on public.ai_conversations
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_email_verified());

create policy "ai_messages_owner_all" on public.ai_messages
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_email_verified());

create policy "ai_usage_logs_select_own_or_admin" on public.ai_usage_logs
  for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy "ai_usage_logs_insert_own" on public.ai_usage_logs
  for insert to authenticated with check (user_id = auth.uid() and public.is_email_verified());

-- ───────────────────────── Community & Governance Policies ─────────────────────────
create policy "community_profiles_select_auth" on public.community_profiles
  for select to authenticated using (true);
create policy "community_profiles_insert_own" on public.community_profiles
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_email_verified() and verified_researcher = false and account_status = 'active');
create policy "community_profiles_update_own_or_admin" on public.community_profiles
  for update to authenticated using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid() or public.is_admin());

create policy "community_groups_select" on public.community_groups
  for select to authenticated
  using (visibility in ('public', 'approval') or auth.uid() = any(member_ids) or creator_id = auth.uid() or public.is_admin());
create policy "community_groups_insert" on public.community_groups
  for insert to authenticated
  with check (creator_id = auth.uid() and public.is_email_verified() and auth.uid() = any(member_ids));
create policy "community_groups_update" on public.community_groups
  for update to authenticated
  using (creator_id = auth.uid() or auth.uid() = any(moderator_ids) or public.is_admin());
create policy "community_groups_delete" on public.community_groups
  for delete to authenticated using (creator_id = auth.uid() or public.is_admin());

create policy "community_group_members_select" on public.community_group_members
  for select to authenticated using (user_id = auth.uid() or public.is_admin() or exists (
    select 1 from public.community_groups g where g.id = group_id and (g.visibility = 'public' or auth.uid() = any(g.moderator_ids) or g.creator_id = auth.uid())
  ));
create policy "community_group_members_insert" on public.community_group_members
  for insert to authenticated with check (public.is_email_verified() and (user_id = auth.uid() or public.is_admin()));
create policy "community_group_members_delete" on public.community_group_members
  for delete to authenticated using (user_id = auth.uid() or public.is_admin());

create policy "community_posts_select" on public.community_posts
  for select to authenticated
  using (status = 'published' or author_id = auth.uid() or public.is_admin());
create policy "community_posts_insert" on public.community_posts
  for insert to authenticated with check (author_id = auth.uid() and public.is_email_verified() and status in ('draft', 'published'));
create policy "community_posts_update" on public.community_posts
  for update to authenticated using (author_id = auth.uid() or public.is_admin()) with check (author_id = auth.uid() or public.is_admin());
create policy "community_posts_delete" on public.community_posts
  for delete to authenticated using (author_id = auth.uid() or public.is_admin());

create policy "community_comments_select" on public.community_comments
  for select to authenticated using (status = 'published' or author_id = auth.uid() or public.is_admin());
create policy "community_comments_insert" on public.community_comments
  for insert to authenticated with check (author_id = auth.uid() and public.is_email_verified() and status = 'published');
create policy "community_comments_update" on public.community_comments
  for update to authenticated using (author_id = auth.uid() or public.is_admin()) with check (author_id = auth.uid() or public.is_admin());
create policy "community_comments_delete" on public.community_comments
  for delete to authenticated using (author_id = auth.uid() or public.is_admin());

create policy "community_reactions_select" on public.community_reactions
  for select to authenticated using (true);
create policy "community_reactions_insert" on public.community_reactions
  for insert to authenticated with check (user_id = auth.uid() and public.is_email_verified());
create policy "community_reactions_delete" on public.community_reactions
  for delete to authenticated using (user_id = auth.uid());

create policy "community_saves_owner_all" on public.community_saves
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_email_verified());

create policy "peer_review_requests_select" on public.peer_review_requests
  for select to authenticated using (true);
create policy "peer_review_requests_insert" on public.peer_review_requests
  for insert to authenticated with check (author_id = auth.uid() and public.is_email_verified());
create policy "peer_review_requests_update" on public.peer_review_requests
  for update to authenticated using (author_id = auth.uid() or public.is_admin());
create policy "peer_review_requests_delete" on public.peer_review_requests
  for delete to authenticated using (author_id = auth.uid() or public.is_admin());

create policy "peer_review_comments_select" on public.peer_review_comments
  for select to authenticated using (true);
create policy "peer_review_comments_insert" on public.peer_review_comments
  for insert to authenticated with check (reviewer_id = auth.uid() and public.is_email_verified());
create policy "peer_review_comments_update" on public.peer_review_comments
  for update to authenticated using (reviewer_id = auth.uid() or public.is_admin());
create policy "peer_review_comments_delete" on public.peer_review_comments
  for delete to authenticated using (reviewer_id = auth.uid() or public.is_admin());

create policy "user_notifications_select_own" on public.user_notifications
  for select to authenticated using (recipient_id = auth.uid());
create policy "user_notifications_insert_verified" on public.user_notifications
  for insert to authenticated with check (actor_id = auth.uid() and public.is_email_verified() and read = false);
create policy "user_notifications_update_own" on public.user_notifications
  for update to authenticated using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());
create policy "user_notifications_delete_own" on public.user_notifications
  for delete to authenticated using (recipient_id = auth.uid());

create policy "community_reports_select" on public.community_reports
  for select to authenticated using (reporter_id = auth.uid() or public.is_admin());
create policy "community_reports_insert" on public.community_reports
  for insert to authenticated with check (reporter_id = auth.uid() and public.is_email_verified() and status = 'open');
create policy "community_reports_update_admin" on public.community_reports
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "community_moderation_logs_admin" on public.community_moderation_logs
  for select to authenticated using (public.is_admin());
create policy "community_moderation_logs_insert_admin" on public.community_moderation_logs
  for insert to authenticated with check (public.is_admin() and actor_id = auth.uid());

create policy "launch_audit_snapshots_admin_select" on public.launch_audit_snapshots
  for select to authenticated using (public.is_admin());
create policy "launch_audit_snapshots_admin_insert" on public.launch_audit_snapshots
  for insert to authenticated with check (public.is_admin() and actor_id = auth.uid());

-- ───────────────────────── Billing & Catalog Policies (Server-Only Writes) ─────────────────────────
create policy "subscription_settings_public_read" on public.subscription_settings
  for select to anon, authenticated using (true);

create policy "subscription_plans_public_read" on public.subscription_plans
  for select to anon, authenticated using (is_active = true or public.is_admin());

create policy "credit_packages_public_read" on public.credit_packages
  for select to anon, authenticated using (is_active = true or public.is_admin());

create policy "free_trial_usage_select_own" on public.free_trial_usage
  for select to authenticated using (user_id = auth.uid() or public.is_admin());

create policy "user_subscriptions_select_own" on public.user_subscriptions
  for select to authenticated using (user_id = auth.uid() or public.is_admin());

create policy "subscription_periods_select_own" on public.subscription_periods
  for select to authenticated using (user_id = auth.uid() or public.is_admin());

create policy "credit_wallets_select_own" on public.credit_wallets
  for select to authenticated using (user_id = auth.uid() or public.is_admin());

create policy "credit_transactions_select_own" on public.credit_transactions
  for select to authenticated using (user_id = auth.uid() or public.is_admin());

create policy "payment_orders_select_own" on public.payment_orders
  for select to authenticated using (user_id = auth.uid() or public.is_admin());

create policy "payment_events_select_admin" on public.payment_events
  for select to authenticated using (public.is_admin());

create policy "translation_reservations_select_own" on public.translation_reservations
  for select to authenticated using (user_id = auth.uid() or public.is_admin());

create policy "subscription_audit_logs_select_admin" on public.subscription_audit_logs
  for select to authenticated using (public.is_admin());

create policy "billing_notifications_select_own" on public.billing_notifications
  for select to authenticated using (user_id = auth.uid() or public.is_admin());

-- ───────────────────────── Storage Buckets (Replacing Base64 Firestore Blobs) ─────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('inscription-scans', 'inscription-scans', false, 12582912, array['image/jpeg', 'image/png', 'image/webp']),
  ('field-media', 'field-media', false, 12582912, array['image/jpeg', 'image/png', 'image/webp']),
  ('community-media', 'community-media', false, 8388608, array['image/jpeg', 'image/png', 'image/webp']),
  ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Path-scoped storage policies: {user_id}/...
create policy "storage_scans_owner" on storage.objects
  for all to authenticated
  using (bucket_id = 'inscription-scans' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'inscription-scans' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "storage_field_owner_or_admin" on storage.objects
  for all to authenticated
  using (bucket_id = 'field-media' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()))
  with check (bucket_id = 'field-media' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

create policy "storage_community_read" on storage.objects
  for select to authenticated using (bucket_id = 'community-media');
create policy "storage_community_write_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'community-media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "storage_community_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'community-media' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

create policy "storage_avatars_public_read" on storage.objects
  for select to anon, authenticated using (bucket_id = 'avatars');
create policy "storage_avatars_write_own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "storage_avatars_update_own" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "storage_avatars_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
