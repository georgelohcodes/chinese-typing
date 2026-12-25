-- Accounts, saved progress and daily reminders. Each student reaches only their own rows.

-- ---------- progress: one row for each student, written by account.js
create table public.saves (
  student uuid primary key default auth.uid() references auth.users on delete cascade,
  version int not null default 1,                -- a device may only write on top of the version it has read
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) < 3000000),
  at timestamptz not null default now()
);
alter table public.saves enable row level security;
create policy own on public.saves for all to authenticated using (student = (select auth.uid())) with check (student = (select auth.uid()));
revoke all on public.saves from anon, authenticated;
grant select, insert, update on public.saves to authenticated;

-- ---------- reminders. Written only through the functions below.
create table public.reminders (
  student uuid primary key references auth.users on delete cascade,
  at time not null, zone text not null,          -- the student's own clock
  mail boolean not null default false,
  sent date,                                     -- the day of the last one
  ignored int not null default 0,                -- sent since the student last practised
  stop uuid not null unique default gen_random_uuid()   -- in the link that turns them off
);
create table public.devices (
  endpoint text primary key check (endpoint like 'https://%' and length(endpoint) < 1000),
  student uuid not null references auth.users on delete cascade,
  p256dh text not null check (length(p256dh) < 200), auth text not null check (length(auth) < 100),
  at timestamptz not null default now()
);
create index on public.devices (student);
alter table public.reminders enable row level security;
alter table public.devices enable row level security;
revoke all on public.reminders, public.devices from anon, authenticated;
grant select (student, at, zone, mail) on public.reminders to authenticated;
create policy own on public.reminders for select to authenticated using (student = (select auth.uid()));

create function public.set_reminder(at time, zone text, mail boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  perform now() at time zone zone;               -- an unknown zone is an error here, not later for everyone
  insert into public.reminders (student, at, zone, mail) values (auth.uid(), set_reminder.at, set_reminder.zone, set_reminder.mail)
  on conflict (student) do update set at = excluded.at, zone = excluded.zone, mail = excluded.mail, ignored = 0;
end $$;
create function public.end_reminder() returns void language sql security definer set search_path = '' as $$
  delete from public.reminders where student = auth.uid();
$$;
-- From the link in a mail: no sign-in needed, the code in the link is enough
create function public.stop_reminder(code uuid) returns void language sql security definer set search_path = '' as $$
  delete from public.reminders where stop = code;
$$;
-- A phone or browser that wants notifications. It belongs to whoever signed in on it last. At most 10 for each student.
create function public.add_device(endpoint text, p256dh text, auth text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into public.devices as d (endpoint, student, p256dh, auth) values (add_device.endpoint, auth.uid(), add_device.p256dh, add_device.auth)
  on conflict on constraint devices_pkey do update set student = excluded.student, p256dh = excluded.p256dh, auth = excluded.auth, at = now();
  delete from public.devices d where d.student = auth.uid() and d.endpoint not in (select x.endpoint from public.devices x where x.student = auth.uid() order by x.at desc limit 10);
end $$;
create function public.drop_device(endpoint text) returns void language sql security definer set search_path = '' as $$
  delete from public.devices d where d.endpoint = drop_device.endpoint and d.student = auth.uid();
$$;
create function public.delete_me() returns void language sql security definer set search_path = '' as $$
  delete from auth.users where id = auth.uid();  -- everything else goes with it
$$;

-- ---------- who gets a reminder now
create function public.obj(j jsonb) returns jsonb language sql immutable set search_path = '' as $$ select case when jsonb_typeof(j) = 'object' then j else '{}'::jsonb end $$;
-- At most one a day, only when the student has not practised today, up to 3 hours late.
-- After 3 without an answer: one a week. After 4 of those: none, until the student practises again.
-- Marked as sent before it is sent: a fault costs one reminder, but nobody ever gets two.
create function public.due_reminders(moment timestamptz default now()) returns table (student uuid, email text, mail boolean, stop uuid, words int, ignored int, devices jsonb)
language sql security definer set search_path = '' as $$
  with clock as (
    select r.*, (moment at time zone r.zone)::date as today, moment at time zone r.zone as local, public.obj(s.data -> 'game' -> 'days') as days, public.obj(s.data -> 'words') as w, public.obj(s.data -> 'book') as b
    from public.reminders r left join public.saves s on s.student = r.student
  ), chance as (
    select c.*, case when (select max(k) from jsonb_object_keys(c.days) k where k ~ '^\d{4}-\d\d-\d\d$') >= c.sent::text then 0 else c.ignored end as n
    from clock c where c.local >= c.today + c.at and c.local < c.today + c.at + interval '3 hours' and not c.days ? c.today::text and (c.sent is null or c.sent < c.today)
  ), picked as (
    select * from chance where n < 3 or n < 7 and sent <= today - 7 limit 500
  ), marked as (
    update public.reminders r set sent = p.today, ignored = p.n + 1 from picked p where r.student = p.student and r.sent is not distinct from p.sent returning r.student
  )
  select p.student, u.email::text, p.mail, p.stop,
    (select count(*)::int from (select jsonb_object_keys(p.b) union select e.key from jsonb_each(p.w) e where e.value ->> 'due' <= p.today::text) x), p.n,
    coalesce((select jsonb_agg(jsonb_build_object('endpoint', d.endpoint, 'p256dh', d.p256dh, 'auth', d.auth)) from public.devices d where d.student = p.student), '[]'::jsonb)
  from picked p join marked m on m.student = p.student join auth.users u on u.id = p.student;
$$;

revoke all on all functions in schema public from public, anon, authenticated;
grant execute on function public.set_reminder, public.end_reminder, public.add_device, public.drop_device, public.delete_me to authenticated;
grant execute on function public.stop_reminder to anon, authenticated, service_role;
grant execute on function public.due_reminders to service_role;
grant select, delete on public.devices to service_role;

-- ---------- every 5 minutes. Does nothing until the two secrets are in the vault (see README)
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('remind', '*/5 * * * *', $$
  select net.http_post(url := u.decrypted_secret, headers := jsonb_build_object('content-type', 'application/json', 'x-remind-key', k.decrypted_secret), timeout_milliseconds := 60000)
  from vault.decrypted_secrets u, vault.decrypted_secrets k where u.name = 'remind_url' and k.name = 'remind_key'
$$);
