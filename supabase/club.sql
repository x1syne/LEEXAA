-- Apply after schema.sql. Never expose the app schema to the Data API.
create table app.club_members (
  id text primary key check (id ~ '^[0-9a-f]{64}$'),
  name text not null check(length(name) between 1 and 50),
  sport text not null check(length(sport) between 1 and 45),
  bio text not null check(length(bio)<=300)
);
create table app.club_scores (
  member text not null references app.club_members on delete cascade,
  day date not null,
  method text not null check(method in ('reach','flight')),
  jump_type text not null check(jump_type in ('standing','approach')),
  cm numeric(4,1) not null check(cm between 0 and 500),
  primary key(member, day, method, jump_type)
);
create table app.club_posts (
  id uuid primary key,
  author text not null references app.club_members on delete cascade,
  created timestamptz not null default now(),
  kind text not null check(kind in ('plan','quote','video','note')),
  body text not null check(length(body) between 1 and 1500),
  -- Frozen, validated training template without personal schedule or logs.
  plan jsonb,
  video boolean not null default false,
  check((kind='plan')=(plan is not null)),
  check(plan is null or jsonb_typeof(plan)='object'),
  check(kind<>'quote' or length(body)<=220),
  check((kind<>'video' or video) and (not video or kind in ('plan','video')))
);
create index club_posts_author on app.club_posts(author);
create index club_posts_recent on app.club_posts(created desc,id);
create table app.club_reviews (
  post_id uuid not null references app.club_posts on delete cascade,
  author text not null references app.club_members on delete cascade,
  body text not null check(length(body) between 1 and 600),
  stars smallint not null check(stars between 1 and 5),
  primary key(post_id,author)
);
create index club_reviews_author on app.club_reviews(author);
create table app.club_likes (
  post_id uuid not null references app.club_posts on delete cascade,
  author text not null references app.club_members on delete cascade,
  primary key(post_id,author)
);
create index club_likes_author on app.club_likes(author);

do $$ declare t text; begin
  foreach t in array array['club_members','club_scores','club_posts','club_reviews','club_likes'] loop
    execute format('alter table app.%I enable row level security',t);
    execute format('revoke all on app.%I from public,anon,authenticated',t);
    execute format('grant select,insert,update,delete on app.%I to lyokha_backend',t);
    execute format('create policy backend_access on app.%I to lyokha_backend using (true) with check (true)',t);
  end loop;
end $$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('club-videos','club-videos',false,104857600,array['video/mp4','video/webm','video/quicktime']);
