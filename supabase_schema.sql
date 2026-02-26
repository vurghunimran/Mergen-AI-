-- Mergen Supabase schema (Credits-based platform)
-- Run this in Supabase SQL Editor

begin;

create extension if not exists pgcrypto;

-- In-place upgrade support for projects that started with older schemas.
alter table if exists public.profiles add column if not exists role text default 'client';
alter table if exists public.profiles add column if not exists full_name text;
alter table if exists public.profiles add column if not exists company_name text;
alter table if exists public.profiles add column if not exists credit_balance int default 0;
alter table if exists public.profiles add column if not exists lifetime_credits int default 0;
alter table if exists public.profiles add column if not exists trust_score int default 0;
alter table if exists public.profiles add column if not exists location_region text;
alter table if exists public.profiles add column if not exists age_min int;
alter table if exists public.profiles add column if not exists age_max int;
alter table if exists public.profiles add column if not exists financial_range text;
alter table if exists public.profiles add column if not exists interests text[];
alter table if exists public.profiles add column if not exists gender text;
alter table if exists public.profiles add column if not exists education_level text;
alter table if exists public.profiles add column if not exists email_opt_in boolean default true;
update public.profiles set email_opt_in = true where email_opt_in is null;

alter table if exists public.surveys add column if not exists client_id uuid;
alter table if exists public.surveys add column if not exists status text default 'draft';
alter table if exists public.surveys add column if not exists target_location_regions text[] default '{}'::text[];
alter table if exists public.surveys add column if not exists target_age_min int;
alter table if exists public.surveys add column if not exists target_age_max int;
alter table if exists public.surveys add column if not exists target_financial_ranges text[] default '{}'::text[];
alter table if exists public.surveys add column if not exists target_interests text[] default '{}'::text[];
alter table if exists public.surveys add column if not exists target_genders text[] default '{}'::text[];
alter table if exists public.surveys add column if not exists target_education_levels text[] default '{}'::text[];
alter table if exists public.surveys add column if not exists respondent_limit int default 50;
alter table if exists public.surveys add column if not exists reward_credit_min int default 20;
alter table if exists public.surveys add column if not exists reward_credit_max int default 60;
alter table if exists public.surveys add column if not exists published_at timestamptz;
alter table if exists public.surveys add column if not exists closed_at timestamptz;
alter table if exists public.surveys add column if not exists updated_at timestamptz default now();

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public' and table_name = 'surveys' and column_name = 'user_id'
  ) then
    execute 'update public.surveys set client_id = user_id where client_id is null';
  end if;
end
$$;

alter table if exists public.surveys drop constraint if exists surveys_status_check;
alter table if exists public.surveys
  add constraint surveys_status_check
  check (status in ('Draft', 'Active', 'Closed', 'draft', 'active', 'published', 'closed'));

update public.surveys set status = lower(status) where status in ('Draft', 'Active', 'Closed');
update public.surveys set status = 'published' where status = 'active';
update public.surveys set status = 'draft' where status not in ('draft', 'published', 'closed');

alter table if exists public.surveys drop constraint if exists surveys_status_check;
alter table if exists public.surveys
  add constraint surveys_status_check
  check (status in ('draft', 'published', 'closed'));

alter table if exists public.survey_questions add column if not exists survey_id uuid;
alter table if exists public.survey_questions add column if not exists type text;
alter table if exists public.survey_questions add column if not exists question_text text;
alter table if exists public.survey_questions add column if not exists options jsonb;
alter table if exists public.survey_questions add column if not exists order_index int default 0;

-- Enum-like checks via constraints

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'client' check (role in ('client','community')),
  full_name text,
  company_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Community fields
  credit_balance int not null default 0,
  lifetime_credits int not null default 0,
  trust_score int not null default 0 check (trust_score between 0 and 100),
  location_region text,
  age_min int,
  age_max int,
  financial_range text,
  interests text[],
  gender text,
  education_level text,
  email_opt_in boolean not null default true
);

create table if not exists public.surveys (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text,
  status text not null default 'draft' check (status in ('draft','published','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  closed_at timestamptz,

  target_location_regions text[] not null default '{}'::text[],
  target_age_min int,
  target_age_max int,
  target_financial_ranges text[] not null default '{}'::text[],
  target_interests text[] not null default '{}'::text[],
  target_genders text[] not null default '{}'::text[],
  target_education_levels text[] not null default '{}'::text[],
  respondent_limit int not null default 50 check (respondent_limit in (50,100,250,500,1000)),
  reward_credit_min int not null default 20,
  reward_credit_max int not null default 60
);

create table if not exists public.survey_questions (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid not null references public.surveys(id) on delete cascade,
  type text not null check (type in ('single_choice','multi_choice','text','rating')),
  question_text text not null,
  options jsonb,
  order_index int not null default 0
);

create table if not exists public.survey_assignments (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid not null references public.surveys(id) on delete cascade,
  community_user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'available' check (status in ('available','started','submitted','rejected','paid')),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  submitted_at timestamptz,
  paid_at timestamptz,
  notified_available boolean not null default false,
  unique (survey_id, community_user_id)
);

create table if not exists public.survey_responses (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid not null references public.surveys(id) on delete cascade,
  community_user_id uuid not null references public.profiles(id) on delete cascade,
  answers jsonb not null default '{}'::jsonb,
  completion_time_seconds int,
  created_at timestamptz not null default now()
);

create table if not exists public.credit_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in ('earn','spend','withdraw','adjust')),
  amount int not null,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.rewards (
  id uuid primary key default gen_random_uuid(),
  partner_name text not null,
  title text not null,
  description text,
  category text,
  cost_credits int not null,
  is_withdraw_reward boolean not null default false,
  active boolean not null default true,
  image_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.reward_redemptions (
  id uuid primary key default gen_random_uuid(),
  reward_id uuid not null references public.rewards(id),
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'requested' check (status in ('requested','approved','delivered','rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  delivery_meta jsonb
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in (
    'survey_available','survey_closed','credits_earned','reward_unlocked',
    'withdraw_requested','withdraw_approved','reward_redeemed'
  )),
  title text not null,
  body text,
  meta jsonb not null default '{}'::jsonb,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.survey_email_queue (
  id uuid primary key default gen_random_uuid(),
  survey_id uuid not null references public.surveys(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  to_email text not null,
  full_name text,
  survey_title text not null,
  survey_description text,
  status text not null default 'pending' check (status in ('pending','processing','sent','failed')),
  attempts int not null default 0,
  last_error text,
  scheduled_at timestamptz not null default now(),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (survey_id, user_id)
);

-- Indexes
create index if not exists idx_surveys_client_id on public.surveys(client_id);
create index if not exists idx_surveys_status on public.surveys(status);
create index if not exists idx_questions_survey_id on public.survey_questions(survey_id);
create index if not exists idx_assignments_user_id on public.survey_assignments(community_user_id);
create index if not exists idx_assignments_survey_id on public.survey_assignments(survey_id);
create index if not exists idx_responses_survey_id on public.survey_responses(survey_id);
create index if not exists idx_credit_tx_user_id on public.credit_transactions(user_id);
create index if not exists idx_notifications_user_id on public.notifications(user_id);
create index if not exists idx_rewards_active on public.rewards(active);
create index if not exists idx_survey_email_queue_status_scheduled on public.survey_email_queue(status, scheduled_at);

-- updated_at trigger
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists trg_surveys_updated_at on public.surveys;
create trigger trg_surveys_updated_at before update on public.surveys
for each row execute function public.set_updated_at();

drop trigger if exists trg_reward_redemptions_updated_at on public.reward_redemptions;
create trigger trg_reward_redemptions_updated_at before update on public.reward_redemptions
for each row execute function public.set_updated_at();

-- Auto-create profile
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    case when coalesce(new.raw_user_meta_data->>'user_type', 'client') = 'community' then 'community' else 'client' end
  )
  on conflict (id) do update
  set full_name = excluded.full_name,
      role = excluded.role,
      updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- RLS
alter table public.profiles enable row level security;
alter table public.surveys enable row level security;
alter table public.survey_questions enable row level security;
alter table public.survey_assignments enable row level security;
alter table public.survey_responses enable row level security;
alter table public.credit_transactions enable row level security;
alter table public.rewards enable row level security;
alter table public.reward_redemptions enable row level security;
alter table public.notifications enable row level security;
alter table public.survey_email_queue enable row level security;

create or replace function public.is_assigned_to_survey(p_survey_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.survey_assignments a
    where a.survey_id = p_survey_id
      and a.community_user_id = auth.uid()
  );
$$;

drop policy if exists "profiles_self_read" on public.profiles;
drop policy if exists "profiles_self_update" on public.profiles;
drop policy if exists "clients_manage_surveys" on public.surveys;
drop policy if exists "community_read_assigned_surveys" on public.surveys;
drop policy if exists "clients_manage_questions" on public.survey_questions;
drop policy if exists "community_read_questions" on public.survey_questions;
drop policy if exists "community_read_assignments" on public.survey_assignments;
drop policy if exists "clients_read_assignments" on public.survey_assignments;
drop policy if exists "community_insert_response" on public.survey_responses;
drop policy if exists "community_read_response" on public.survey_responses;
drop policy if exists "client_read_response" on public.survey_responses;
drop policy if exists "credit_tx_self_read" on public.credit_transactions;
drop policy if exists "rewards_read" on public.rewards;
drop policy if exists "reward_redemptions_self_read" on public.reward_redemptions;
drop policy if exists "reward_redemptions_self_insert" on public.reward_redemptions;
drop policy if exists "notifications_self_read" on public.notifications;
drop policy if exists "notifications_self_update" on public.notifications;
drop policy if exists "clients_read_own_email_queue" on public.survey_email_queue;

-- Profiles
create policy "profiles_self_read" on public.profiles
for select using (auth.uid() = id);

create policy "profiles_self_update" on public.profiles
for update using (auth.uid() = id);

-- Surveys
create policy "clients_manage_surveys" on public.surveys
for all using (auth.uid() = client_id) with check (auth.uid() = client_id);

create policy "community_read_assigned_surveys" on public.surveys
for select using (
  status = 'published'
  and public.is_assigned_to_survey(id)
);

-- Survey questions
create policy "clients_manage_questions" on public.survey_questions
for all using (
  exists (select 1 from public.surveys s where s.id = survey_id and s.client_id = auth.uid())
) with check (
  exists (select 1 from public.surveys s where s.id = survey_id and s.client_id = auth.uid())
);

create policy "community_read_questions" on public.survey_questions
for select using (
  exists (
    select 1 from public.survey_assignments a
    join public.surveys s on s.id = a.survey_id
    where a.survey_id = survey_id
      and a.community_user_id = auth.uid()
      and s.status = 'published'
  )
);

-- Assignments
create policy "community_read_assignments" on public.survey_assignments
for select using (community_user_id = auth.uid());

create policy "clients_read_assignments" on public.survey_assignments
for select using (
  exists (select 1 from public.surveys s where s.id = survey_id and s.client_id = auth.uid())
);

-- Responses
create policy "community_insert_response" on public.survey_responses
for insert with check (community_user_id = auth.uid());

create policy "community_read_response" on public.survey_responses
for select using (community_user_id = auth.uid());

create policy "client_read_response" on public.survey_responses
for select using (
  exists (select 1 from public.surveys s where s.id = survey_id and s.client_id = auth.uid())
);

-- Credit transactions
create policy "credit_tx_self_read" on public.credit_transactions
for select using (user_id = auth.uid());

-- Rewards
create policy "rewards_read" on public.rewards
for select using (true);

-- Reward redemptions
create policy "reward_redemptions_self_read" on public.reward_redemptions
for select using (user_id = auth.uid());

create policy "reward_redemptions_self_insert" on public.reward_redemptions
for insert with check (user_id = auth.uid());

-- Notifications
create policy "notifications_self_read" on public.notifications
for select using (user_id = auth.uid());

create policy "notifications_self_update" on public.notifications
for update using (user_id = auth.uid());

create policy "clients_read_own_email_queue" on public.survey_email_queue
for select using (
  exists (
    select 1
    from public.surveys s
    where s.id = survey_id
      and s.client_id = auth.uid()
  )
);

-- RPC functions

create or replace function public.publish_survey(p_survey_id uuid)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int := 0;
  v_survey public.surveys%rowtype;
begin
  select * into v_survey from public.surveys where id = p_survey_id and client_id = auth.uid();
  if not found then
    raise exception 'Survey not found or not owned by caller';
  end if;

  update public.surveys
  set status = 'published', published_at = now()
  where id = p_survey_id;

  with candidate_pool as (
    select
      p.id as community_user_id,
      p.created_at,
      coalesce(p.trust_score, 0) as trust_score,
      case when p.created_at >= now() - interval '30 days' then 1 else 2 end as newcomer_tier,
      case
        when coalesce(p.trust_score, 0) >= 80 then 3
        when coalesce(p.trust_score, 0) >= 45 then 2
        else 1
      end as trust_tier
    from public.profiles p
    where (p.role in ('community', 'community_member') or p.role is null)
      and (
        array_length(v_survey.target_location_regions, 1) is null
        or 'Global' = any(v_survey.target_location_regions)
        or p.location_region is null
        or p.location_region = any(v_survey.target_location_regions)
      )
      and (
        v_survey.target_age_min is null
        or v_survey.target_age_max is null
        or (coalesce(p.age_min, 0) <= v_survey.target_age_max and coalesce(p.age_max, 120) >= v_survey.target_age_min)
      )
      and (
        array_length(v_survey.target_financial_ranges, 1) is null
        or p.financial_range is null
        or p.financial_range = any(v_survey.target_financial_ranges)
      )
      and (
        array_length(v_survey.target_interests, 1) is null
        or p.interests is null
        or p.interests && v_survey.target_interests
      )
      and (
        array_length(v_survey.target_genders, 1) is null
        or p.gender is null
        or p.gender = any(v_survey.target_genders)
      )
      and (
        array_length(v_survey.target_education_levels, 1) is null
        or p.education_level is null
        or p.education_level = any(v_survey.target_education_levels)
      )
  ),
  ranked as (
    select
      cp.*,
      row_number() over (partition by cp.newcomer_tier, cp.trust_tier order by random()) as rn
    from candidate_pool cp
  ),
  fair_mix as (
    select
      v_survey.id as survey_id,
      r.community_user_id,
      'available'::text as status,
      ((r.rn - 1) * 6 + ((r.newcomer_tier - 1) * 3) + r.trust_tier) as mix_order
    from ranked r
    order by mix_order, random()
    limit v_survey.respondent_limit
  )
  insert into public.survey_assignments (survey_id, community_user_id, status)
  select survey_id, community_user_id, status
  from fair_mix
  on conflict (survey_id, community_user_id) do nothing;

  get diagnostics v_count = row_count;

  -- Fallback: if strict targeting produced no assignments, fill with any community users.
  if v_count = 0 then
    insert into public.survey_assignments (survey_id, community_user_id, status)
    select p_survey_id, p.id, 'available'
    from public.profiles p
    where (p.role in ('community', 'community_member') or p.role is null)
      and not exists (
        select 1
        from public.survey_assignments a
        where a.survey_id = p_survey_id and a.community_user_id = p.id
      )
    order by random()
    limit coalesce(v_survey.respondent_limit, 50)
    on conflict (survey_id, community_user_id) do nothing;

    get diagnostics v_count = row_count;
  end if;

  insert into public.notifications (user_id, type, title, body, meta)
  select a.community_user_id, 'survey_available', 'New survey available', v_survey.title,
         jsonb_build_object('survey_id', v_survey.id)
  from public.survey_assignments a
  where a.survey_id = v_survey.id;

  -- Queue personalized emails in controlled batches, not all at once.
  insert into public.survey_email_queue (
    survey_id, user_id, to_email, full_name, survey_title, survey_description, scheduled_at
  )
  select
    a.survey_id,
    a.community_user_id,
    u.email,
    p.full_name,
    v_survey.title,
    left(coalesce(v_survey.description, ''), 500),
    now() + ((row_number() over (order by a.created_at) - 1) / 25) * interval '1 minute'
  from public.survey_assignments a
  join public.profiles p on p.id = a.community_user_id
  join auth.users u on u.id = a.community_user_id
  where a.survey_id = v_survey.id
    and a.notified_available = false
    and coalesce(p.email_opt_in, true) = true
    and u.email is not null
  on conflict (survey_id, user_id) do nothing;

  update public.survey_assignments
  set notified_available = true
  where survey_id = v_survey.id
    and notified_available = false;

  return v_count;
end;
$$;

create or replace function public.claim_survey_email_jobs(p_limit int default 25)
returns table(
  id uuid,
  survey_id uuid,
  user_id uuid,
  to_email text,
  full_name text,
  survey_title text,
  survey_description text,
  attempts int
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() <> 'service_role' then
    raise exception 'Not authorized';
  end if;

  return query
  with claimed as (
    select q.id
    from public.survey_email_queue q
    where q.status in ('pending', 'failed')
      and q.scheduled_at <= now()
      and q.attempts < 5
    order by q.scheduled_at asc
    for update skip locked
    limit greatest(1, least(p_limit, 200))
  ),
  updated as (
    update public.survey_email_queue q
    set status = 'processing'
    where q.id in (select c.id from claimed c)
    returning q.id, q.survey_id, q.user_id, q.to_email, q.full_name, q.survey_title, q.survey_description, q.attempts
  )
  select * from updated;
end;
$$;

create or replace function public.start_survey(p_survey_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.survey_assignments
  set status = 'started', started_at = now()
  where survey_id = p_survey_id
    and community_user_id = auth.uid()
    and status = 'available';

  if not found then
    raise exception 'Survey not available to start';
  end if;
end;
$$;

create or replace function public.award_credits_for_submission(
  p_survey_id uuid,
  p_user_id uuid,
  p_response_id uuid,
  p_ai_quality_score int default null,
  p_ai_trust_delta int default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_survey public.surveys%rowtype;
  v_question_count int := 0;
  v_answer_count int := 0;
  v_completion int := 0;
  v_time int := 0;
  v_score int := 0;
  v_credits int := 0;
  v_trust_delta int := 0;
  v_resp public.survey_responses%rowtype;
begin
  select * into v_survey from public.surveys where id = p_survey_id;
  if not found then raise exception 'Survey not found'; end if;

  select * into v_resp from public.survey_responses where id = p_response_id;
  if not found then raise exception 'Response not found'; end if;

  select count(*) into v_question_count from public.survey_questions where survey_id = p_survey_id;
  select count(*) into v_answer_count
  from jsonb_each(coalesce(v_resp.answers, '{}'::jsonb));
  v_completion := case when v_question_count = 0 then 0 else (v_answer_count::numeric / v_question_count::numeric * 100)::int end;
  v_time := coalesce(v_resp.completion_time_seconds, 0);

  v_score := greatest(0, least(100,
    (v_completion * 60 / 100) +
    case when v_time = 0 then 0
         when v_time < 30 then 5
         when v_time < 120 then 20
         when v_time < 300 then 10
         else 5 end
  ));

  if p_ai_quality_score is not null then
    -- Blend deterministic heuristic with AI score to reduce noisy outputs.
    v_score := greatest(0, least(100, ((v_score * 60) + (greatest(0, least(100, p_ai_quality_score)) * 40)) / 100));
  end if;

  v_credits := greatest(v_survey.reward_credit_min,
                least(v_survey.reward_credit_max,
                     v_survey.reward_credit_min + ((v_score * (v_survey.reward_credit_max - v_survey.reward_credit_min)) / 100)
                ));

  insert into public.credit_transactions (user_id, type, amount, meta)
  values (p_user_id, 'earn', v_credits, jsonb_build_object('survey_id', p_survey_id, 'quality_score', v_score));

  v_trust_delta := case
    when p_ai_trust_delta is not null then greatest(-8, least(8, p_ai_trust_delta))
    when v_score >= 80 then 2
    when v_score >= 60 then 1
    when v_score >= 40 then 0
    else -1
  end;

  update public.profiles
  set credit_balance = credit_balance + v_credits,
      lifetime_credits = lifetime_credits + v_credits,
      trust_score = least(
        100,
        greatest(
          0,
          trust_score + v_trust_delta
        )
      )
  where id = p_user_id;

  update public.survey_assignments
  set status = 'paid', paid_at = now()
  where survey_id = p_survey_id and community_user_id = p_user_id;

  insert into public.notifications (user_id, type, title, body, meta)
  values (p_user_id, 'credits_earned', 'Credits earned', 'You earned credits for a survey.',
          jsonb_build_object('survey_id', p_survey_id, 'credits', v_credits, 'trust_delta', v_trust_delta));

  return jsonb_build_object(
    'credits_awarded', v_credits,
    'quality_score', v_score,
    'trust_delta', v_trust_delta
  );
end;
$$;

create or replace function public.submit_survey(
  p_survey_id uuid,
  p_answers jsonb,
  p_completion_time_seconds int,
  p_ai_quality_score int default null,
  p_ai_trust_delta int default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_assignment public.survey_assignments%rowtype;
  v_response_id uuid;
  v_award jsonb;
  v_paid_count int := 0;
  v_limit int := 0;
  v_client_id uuid;
begin
  select * into v_assignment
  from public.survey_assignments
  where survey_id = p_survey_id and community_user_id = auth.uid()
    and status in ('available','started');

  if not found then
    raise exception 'Survey not available for submission';
  end if;

  insert into public.survey_responses (survey_id, community_user_id, answers, completion_time_seconds)
  values (p_survey_id, auth.uid(), coalesce(p_answers,'{}'::jsonb), p_completion_time_seconds)
  returning id into v_response_id;

  update public.survey_assignments
  set status = 'submitted', submitted_at = now()
  where id = v_assignment.id;

  v_award := public.award_credits_for_submission(
    p_survey_id,
    auth.uid(),
    v_response_id,
    p_ai_quality_score,
    p_ai_trust_delta
  );

  select s.client_id, coalesce(s.respondent_limit, 0)
  into v_client_id, v_limit
  from public.surveys s
  where s.id = p_survey_id;

  select count(*)
  into v_paid_count
  from public.survey_assignments a
  where a.survey_id = p_survey_id
    and a.status = 'paid';

  if v_limit > 0 and v_paid_count >= v_limit then
    update public.surveys
    set status = 'closed',
        closed_at = coalesce(closed_at, now())
    where id = p_survey_id
      and status <> 'closed';

    insert into public.notifications (user_id, type, title, body, meta)
    select
      v_client_id,
      'survey_closed',
      'Survey target reached',
      'All required responses have been gathered.',
      jsonb_build_object('survey_id', p_survey_id, 'event', 'limit_reached', 'paid_count', v_paid_count, 'respondent_limit', v_limit)
    where v_client_id is not null
      and not exists (
        select 1
        from public.notifications n
        where n.user_id = v_client_id
          and n.type = 'survey_closed'
          and coalesce(n.meta->>'survey_id', '') = p_survey_id::text
          and coalesce(n.meta->>'event', '') = 'limit_reached'
      );
  end if;

  return jsonb_build_object(
    'credits_awarded', coalesce((v_award->>'credits_awarded')::int, 0),
    'quality_score', (v_award->>'quality_score')::int,
    'trust_delta', (v_award->>'trust_delta')::int,
    'response_id', v_response_id
  );
end;
$$;

create or replace function public.close_survey(p_survey_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.surveys
  set status = 'closed', closed_at = now()
  where id = p_survey_id and client_id = auth.uid();

  if not found then
    raise exception 'Survey not found or not owned by caller';
  end if;

  insert into public.notifications (user_id, type, title, body, meta)
  select a.community_user_id, 'survey_closed', 'Survey closed', s.title,
         jsonb_build_object('survey_id', s.id)
  from public.survey_assignments a
  join public.surveys s on s.id = a.survey_id
  where s.id = p_survey_id and a.status in ('available','started');
end;
$$;

create or replace function public.delete_survey(p_survey_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1
    from public.surveys s
    where s.id = p_survey_id
      and s.client_id = auth.uid()
  ) then
    raise exception 'Survey not found or not owned by caller';
  end if;

  delete from public.notifications
  where (meta->>'survey_id')::uuid = p_survey_id;

  delete from public.credit_transactions
  where (meta->>'survey_id')::uuid = p_survey_id;

  delete from public.survey_responses
  where survey_id = p_survey_id;

  delete from public.survey_assignments
  where survey_id = p_survey_id;

  delete from public.survey_questions
  where survey_id = p_survey_id;

  delete from public.surveys
  where id = p_survey_id
    and client_id = auth.uid();
end;
$$;

create or replace function public.redeem_reward(p_reward_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reward public.rewards%rowtype;
  v_profile public.profiles%rowtype;
  v_redemption_id uuid;
  v_tx_type text;
begin
  select * into v_reward from public.rewards where id = p_reward_id and active = true;
  if not found then raise exception 'Reward not found'; end if;

  select * into v_profile from public.profiles where id = auth.uid();
  if not found then raise exception 'Profile not found'; end if;

  if v_profile.role not in ('community', 'community_member') then
    raise exception 'Only community members can redeem rewards';
  end if;

  if v_reward.is_withdraw_reward then
    if v_reward.cost_credits <> 500 then
      raise exception 'Invalid withdraw reward';
    end if;
  end if;

  if v_profile.credit_balance < v_reward.cost_credits then
    raise exception 'Not enough credits';
  end if;

  v_tx_type := case when v_reward.is_withdraw_reward then 'withdraw' else 'spend' end;

  insert into public.credit_transactions (user_id, type, amount, meta)
  values (auth.uid(), v_tx_type, -v_reward.cost_credits,
          jsonb_build_object('reward_id', v_reward.id));

  update public.profiles
  set credit_balance = credit_balance - v_reward.cost_credits
  where id = auth.uid();

  insert into public.reward_redemptions (reward_id, user_id, status)
  values (v_reward.id, auth.uid(), 'requested')
  returning id into v_redemption_id;

  insert into public.notifications (user_id, type, title, body, meta)
  values (auth.uid(),
          case when v_reward.is_withdraw_reward then 'withdraw_requested' else 'reward_redeemed' end,
          'Reward requested', v_reward.title, jsonb_build_object('reward_id', v_reward.id));

  return jsonb_build_object('redemption_id', v_redemption_id);
end;
$$;

create or replace function public.approve_withdrawal(p_redemption_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() <> 'service_role' then
    raise exception 'Not authorized';
  end if;

  update public.reward_redemptions
  set status = 'approved', updated_at = now()
  where id = p_redemption_id;

  insert into public.notifications (user_id, type, title, body, meta)
  select user_id, 'withdraw_approved', 'Withdrawal approved', 'Your withdrawal has been approved.',
         jsonb_build_object('redemption_id', id)
  from public.reward_redemptions
  where id = p_redemption_id;
end;
$$;

create or replace function public.get_survey_region_counts(p_survey_id uuid)
returns table(region text, respondent_count int)
language sql
security definer
set search_path = public
as $$
  select p.location_region as region, count(*)::int
  from public.survey_responses r
  join public.profiles p on p.id = r.community_user_id
  join public.surveys s on s.id = r.survey_id
  where r.survey_id = p_survey_id and s.client_id = auth.uid()
  group by p.location_region
  order by count(*) desc;
$$;

create or replace function public.get_survey_engagement_series(p_survey_id uuid)
returns table(day date, respondent_count int)
language sql
security definer
set search_path = public
as $$
  select (r.created_at::date) as day, count(*)::int
  from public.survey_responses r
  join public.surveys s on s.id = r.survey_id
  where r.survey_id = p_survey_id and s.client_id = auth.uid()
  group by r.created_at::date
  order by day asc;
$$;

-- Seed rewards
insert into public.rewards (partner_name, title, description, category, cost_credits, is_withdraw_reward, active)
values
  ('Nar', 'Nar Mobile - 2GB', '2GB data pack for Nar Mobile users.', 'mobile', 200, false, true),
  ('Misli', 'Misli - 3 AZN Bonus', 'Top up bonus for Misli account.', 'entertainment', 300, false, true),
  ('Bravo', 'Bravo - 5 AZN Off', 'Voucher for Bravo markets.', 'grocery', 500, false, true),
  ('Decathlon', 'Decathlon - 5 AZN Off', 'Voucher for Decathlon purchases.', 'sports', 500, false, true),
  ('Withdraw', 'Withdraw 10 AZN', 'Withdraw 10 AZN after reaching 500 credits.', 'withdraw', 500, true, true)
on conflict do nothing;

commit;
