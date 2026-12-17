-- Apply once to the NEW Lyokha Jump project, never to an unrelated project.
-- app is deliberately absent from Supabase's exposed Data API schemas.
create schema app;
revoke all on schema app from public, anon, authenticated;

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'lyokha_backend') then
    create role lyokha_backend nologin;
  end if;
end $$;
grant lyokha_backend to postgres;
grant usage on schema app to lyokha_backend;

create table app.users (
  id uuid primary key default gen_random_uuid(),
  telegram_id bigint not null unique check (telegram_id > 0),
  display_name text not null check (length(display_name) between 1 and 80),
  role text not null default 'athlete' check (role in ('athlete','admin')),
  standing_reach_cm double precision check (standing_reach_cm between 50 and 350),
  baseline_touch_cm double precision check (baseline_touch_cm between 50 and 500),
  target_touch_cm double precision check (target_touch_cm between 50 and 500),
  timezone text not null default 'Europe/Moscow',
  created_at timestamptz not null default now()
);
create table app.sessions (
  token_hash text primary key check (length(token_hash) = 64),
  user_id uuid not null references app.users(id),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index sessions_user_idx on app.sessions(user_id);
create index sessions_expiry_idx on app.sessions(expires_at);

create table app.jump_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references app.users(id),
  occurred_at timestamptz not null default now(),
  method text not null check (method in ('reach','flight')),
  jump_type text not null check (jump_type in ('standing','approach')),
  raw jsonb not null,
  height_cm double precision not null check (height_cm between 0 and 500),
  calculation_version text not null,
  protocol text not null
);
create index jump_owner_time_idx on app.jump_attempts(user_id, occurred_at desc);

create table app.media_assets (
  id uuid primary key,
  owner_id uuid not null references app.users(id),
  storage_key text not null unique,
  filename text not null,
  mime_type text not null check (mime_type in ('video/mp4','video/webm','video/quicktime')),
  bytes bigint not null check (bytes > 0 and bytes <= 104857600),
  created_at timestamptz not null default now()
);
create index media_owner_idx on app.media_assets(owner_id);
create table app.exercises (
  id uuid primary key default gen_random_uuid(),
  archived boolean not null default false,
  current_version_id uuid,
  created_at timestamptz not null default now()
);
create table app.exercise_versions (
  id uuid primary key default gen_random_uuid(),
  exercise_id uuid not null references app.exercises(id),
  version integer not null check (version > 0),
  title text not null check (length(title) between 1 and 120),
  category text not null check (category in ('strength','jump','mobility')),
  cues text not null check (length(cues) <= 5000),
  media_id uuid references app.media_assets(id),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  unique(exercise_id,version), unique(exercise_id,id)
);
alter table app.exercises add constraint current_version_fk
  foreign key (id,current_version_id) references app.exercise_versions(exercise_id,id);
create index exercise_media_idx on app.exercise_versions(media_id);

create table app.plans (
  id uuid not null default gen_random_uuid(),
  version integer not null check (version > 0),
  title text not null,
  description text not null default '',
  exercises jsonb not null check (jsonb_typeof(exercises) = 'array'),
  published_at timestamptz,
  primary key (id,version)
);
create table app.assignments (
  user_id uuid not null references app.users(id),
  plan_id uuid not null,
  plan_version integer not null,
  created_at timestamptz not null default now(),
  primary key(user_id,plan_id,plan_version),
  foreign key(plan_id,plan_version) references app.plans(id,version)
);
create table app.workouts (
  id uuid primary key,
  user_id uuid not null references app.users(id),
  plan_id uuid not null,
  plan_version integer not null,
  plan_snapshot jsonb not null,
  payload jsonb not null,
  volume_kg_reps double precision not null check (volume_kg_reps >= 0),
  completed_at timestamptz not null default now(),
  foreign key(user_id,plan_id,plan_version) references app.assignments(user_id,plan_id,plan_version)
);
create index workouts_owner_time_idx on app.workouts(user_id,completed_at desc);
create table app.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid not null references app.users(id),
  action text not null,
  entity_id uuid not null,
  created_at timestamptz not null default now()
);

-- Published exercise content and program snapshots cannot be rewritten.
create function app.protect_published() returns trigger language plpgsql
set search_path = '' as $$
begin
  if old.published_at is not null then
    raise exception 'Published versions are immutable';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
revoke all on function app.protect_published() from public, anon, authenticated;
create trigger immutable_exercise_version before update or delete on app.exercise_versions
  for each row execute function app.protect_published();
create trigger immutable_plan_version before update or delete on app.plans
  for each row execute function app.protect_published();

-- RLS excludes all browser roles. The trusted backend role has table access;
-- per-athlete authorization is enforced by parameterized owner-scoped API queries.
do $$ declare t text; begin
  foreach t in array array['users','sessions','jump_attempts','media_assets','exercises',
    'exercise_versions','plans','assignments','workouts','audit_log'] loop
    execute format('alter table app.%I enable row level security',t);
    execute format('create policy backend_access on app.%I to lyokha_backend using (true) with check (true)',t);
  end loop;
end $$;
revoke all on all tables in schema app from public, anon, authenticated;
revoke all on all sequences in schema app from public, anon, authenticated;
grant select,insert,update on app.users,app.sessions,app.exercises,app.exercise_versions to lyokha_backend;
grant delete on app.sessions to lyokha_backend;
grant select,insert on app.jump_attempts,app.media_assets,app.workouts,app.audit_log to lyokha_backend;
grant select on app.plans,app.assignments to lyokha_backend;
grant usage on all sequences in schema app to lyokha_backend;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('exercise-videos','exercise-videos',false,104857600,
  array['video/mp4','video/webm','video/quicktime']);
-- No storage.objects policies: only the server-side secret key can upload/sign.
