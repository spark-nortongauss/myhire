-- Executive Networking (personal relationship management). Additive only: no existing table is changed.
-- Every table is owner-scoped with RLS; child rows reference parents through (user_id, id) so they cannot
-- point at another account's data.

create or replace function public.net_touch_updated_at() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin new.updated_at := now(); return new; end; $$;

create table public.net_organizations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 200),
  website text, linkedin_url text, logo_url text,
  industry text, headquarters text,
  countries text[] not null default '{}',
  company_size text,
  target_status text not null default 'watching' check (target_status in ('target','watching','not_target','search_firm')),
  priority smallint not null default 2 check (priority between 1 and 3),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);

create table public.net_contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  first_name text not null default '',
  last_name text not null default '',
  display_name text not null check (length(btrim(display_name)) between 1 and 200),
  avatar_url text,
  title text,
  organization_id uuid,
  organization_name text,
  department text, functional_area text, seniority text, industry text,
  country text, city text,
  linkedin_url text, email text, phone text, preferred_language text, time_zone text,
  background jsonb not null default '{}'::jsonb,
  hec_affiliation text check (hec_affiliation in ('emba_alumni','emba_current','emba_cohort','full_time_mba','exec_education','masters','other_hec')),
  hec_cohort text,
  categories text[] not null default '{}',
  source text, connection_reason text, shared_context text,
  introduced_by uuid,
  priority smallint not null default 2 check (priority between 1 and 3),
  relationship_strength smallint not null default 0 check (relationship_strength between 0 and 5),
  stage text not null default 'qualified' check (stage in ('qualified','invited','connected','conversation','scheduled','met','active')),
  stage_changed_at timestamptz not null default now(),
  status_flags text[] not null default '{}',
  do_not_contact boolean not null default false,
  archived boolean not null default false,
  connected_at timestamptz,
  last_interaction_at timestamptz,
  next_action text,
  next_action_at timestamptz,
  preferred_channel text,
  relationship_objective text,
  notes text not null default '',
  tags text[] not null default '{}',
  fit_score smallint check (fit_score between 0 and 100),
  fit_breakdown jsonb,
  fit_override smallint check (fit_override between 0 and 100),
  fit_reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  foreign key (user_id, organization_id) references public.net_organizations(user_id, id) on delete set null (organization_id),
  foreign key (user_id, introduced_by) references public.net_contacts(user_id, id) on delete set null (introduced_by)
);

create table public.net_activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  contact_id uuid not null,
  organization_id uuid,
  job_application_id uuid references public.job_applications(id) on delete set null,
  type text not null check (type in ('contact_created','profile_reviewed','invitation_sent','connection_accepted','linkedin_message_sent','linkedin_message_received','email_sent','email_received','phone_call','video_call','coffee_meeting','in_person_meeting','event_interaction','introduction_requested','introduction_received','referral_requested','referral_received','opportunity_identified','note','follow_up_completed','stage_changed')),
  direction text not null default 'outbound' check (direction in ('inbound','outbound','internal')),
  channel text, subject text,
  content text not null default '',
  outcome text,
  is_draft boolean not null default false,
  occurred_at timestamptz not null default now(),
  next_action text,
  created_at timestamptz not null default now(),
  foreign key (user_id, contact_id) references public.net_contacts(user_id, id) on delete cascade,
  foreign key (user_id, organization_id) references public.net_organizations(user_id, id) on delete set null (organization_id)
);

create table public.net_followups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  contact_id uuid not null,
  title text not null check (length(btrim(title)) between 1 and 300),
  task_type text not null default 'follow_up',
  rule_key text,
  due_at timestamptz not null,
  priority smallint not null default 2 check (priority between 1 and 3),
  status text not null default 'open' check (status in ('open','in_progress','snoozed','completed','skipped','cancelled')),
  recommended_channel text,
  suggested_message text,
  related_activity_id uuid references public.net_activities(id) on delete set null,
  job_application_id uuid references public.job_applications(id) on delete set null,
  is_manual boolean not null default false,
  attempt smallint not null default 0,
  completed_at timestamptz,
  outcome text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, contact_id) references public.net_contacts(user_id, id) on delete cascade
);
-- One open automatic suggestion per rule and contact: the engine never duplicates tasks.
create unique index net_followups_one_open_rule on public.net_followups (user_id, contact_id, rule_key)
  where status in ('open','in_progress','snoozed') and not is_manual and rule_key is not null;

create table public.net_meetings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  contact_id uuid,
  organization_id uuid,
  job_application_id uuid references public.job_applications(id) on delete set null,
  title text not null check (length(btrim(title)) between 1 and 300),
  meeting_type text not null default 'coffee_chat' check (meeting_type in ('introductory_call','coffee_chat','career_discussion','mentorship_session','industry_discussion','executive_networking','referral_discussion','headhunter_meeting','alumni_meeting','follow_up_meeting')),
  channel text, location text, meeting_url text,
  starts_at timestamptz not null,
  duration_minutes integer not null default 30 check (duration_minutes between 5 and 480),
  time_zone text not null default 'Europe/Paris',
  objective text not null default '', agenda text not null default '', questions text not null default '',
  status text not null default 'scheduled' check (status in ('scheduled','completed','cancelled')),
  summary text, learnings text, commitments text, possible_intros text,
  ai_prep jsonb, ai_prep_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, contact_id) references public.net_contacts(user_id, id) on delete set null (contact_id),
  foreign key (user_id, organization_id) references public.net_organizations(user_id, id) on delete set null (organization_id)
);

create table public.net_introductions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  connector_id uuid not null,
  target_contact_id uuid,
  target_name text not null check (length(btrim(target_name)) between 1 and 200),
  target_org text,
  kind text not null default 'suggested' check (kind in ('suggested','requested','offered','received')),
  status text not null default 'suggested' check (status in ('suggested','requested','accepted','made','followed_up','declined','paused')),
  notes text not null default '',
  requested_at timestamptz, made_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (user_id, connector_id) references public.net_contacts(user_id, id) on delete cascade,
  foreign key (user_id, target_contact_id) references public.net_contacts(user_id, id) on delete set null (target_contact_id)
);

create table public.net_contact_jobs (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  contact_id uuid not null,
  job_application_id uuid not null references public.job_applications(id) on delete cascade,
  relation text not null default 'insight' check (relation in ('source','referral','insight','hiring_manager','interviewer')),
  created_at timestamptz not null default now(),
  primary key (contact_id, job_application_id),
  foreign key (user_id, contact_id) references public.net_contacts(user_id, id) on delete cascade
);

create table public.net_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  fit_weights jsonb not null default '{"functional":25,"international":20,"industry":15,"seniority":15,"hec_emba":15,"geography":10}'::jsonb,
  followup_rules jsonb not null default '{}'::jsonb,
  max_attempts smallint not null default 2 check (max_attempts between 0 and 5),
  weekly_goals jsonb not null default '{"invitations":10,"conversations":5,"meetings":3}'::jsonb,
  career_goals jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.net_saved_views (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  filters jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Indexes for the access paths the UI uses.
create index net_contacts_user_stage on public.net_contacts (user_id, stage) where not archived;
create index net_contacts_org on public.net_contacts (organization_id);
create index net_activities_user_time on public.net_activities (user_id, occurred_at desc);
create index net_activities_contact on public.net_activities (contact_id, occurred_at desc);
create index net_followups_user_due on public.net_followups (user_id, due_at) where status in ('open','in_progress','snoozed');
create index net_meetings_user_time on public.net_meetings (user_id, starts_at);
create index net_introductions_connector on public.net_introductions (connector_id);

-- updated_at maintenance
do $$ declare t text; begin
  foreach t in array array['net_organizations','net_contacts','net_followups','net_meetings','net_introductions','net_settings'] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.net_touch_updated_at()', t || '_touch', t);
  end loop;
end $$;

-- A logged (not drafted) interaction refreshes the contact's last interaction date.
create or replace function public.net_track_interaction() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if not new.is_draft and new.type <> 'stage_changed' then
    update public.net_contacts
       set last_interaction_at = greatest(coalesce(last_interaction_at, new.occurred_at), new.occurred_at)
     where id = new.contact_id and user_id = new.user_id;
  end if;
  return new;
end; $$;
create trigger net_activities_track after insert on public.net_activities
  for each row execute function public.net_track_interaction();

revoke all on function public.net_touch_updated_at() from public, anon;
revoke all on function public.net_track_interaction() from public, anon;

-- Row level security: owner only, for every networking table.
do $$ declare t text; begin
  foreach t in array array['net_organizations','net_contacts','net_activities','net_followups','net_meetings','net_introductions','net_contact_jobs','net_settings','net_saved_views'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create policy owner_access on public.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
  end loop;
end $$;

-- Linked opportunities must belong to the same account.
create policy own_job_link on public.net_activities as restrictive for all to authenticated
  using (true) with check (job_application_id is null or exists (select 1 from public.job_applications j where j.id = job_application_id and j.user_id = (select auth.uid())));
create policy own_job_link on public.net_followups as restrictive for all to authenticated
  using (true) with check (job_application_id is null or exists (select 1 from public.job_applications j where j.id = job_application_id and j.user_id = (select auth.uid())));
create policy own_job_link on public.net_meetings as restrictive for all to authenticated
  using (true) with check (job_application_id is null or exists (select 1 from public.job_applications j where j.id = job_application_id and j.user_id = (select auth.uid())));
create policy own_job_link on public.net_contact_jobs as restrictive for all to authenticated
  using (true) with check (exists (select 1 from public.job_applications j where j.id = job_application_id and j.user_id = (select auth.uid())));
