-- ---------- homework: a passage of the app (ref) or a text of the teacher (body), one exercise, a last day
create table public.homework (
  id uuid primary key default gen_random_uuid(),
  class uuid not null references public.classes on delete cascade,
  ref text check (ref ~ '^[1-7]-\d{1,3}$'), title text not null check (length(title) between 1 and 80), body text check (length(body) between 1 and 6000),
  n int not null default 1 check (n between 1 and 8),              -- parts of a longer text
  ex int not null check (ex between 0 and 2),                      -- as in the log: copy, fill the gaps, from pinyin
  due date not null, at timestamptz not null default now(),
  check ((ref is null) <> (body is null))
);
create index on public.homework (class, due);
-- The best result of each part. day: the student's own calendar, because a result can arrive days later (no internet)
create table public.handed (
  homework uuid not null references public.homework on delete cascade, student uuid not null references auth.users on delete cascade, part int not null,
  a int not null check (a between 0 and 100), day date not null, at timestamptz not null default now(),
  primary key (homework, student, part)
);
create index on public.handed (student);
-- ---------- student cards: an account without an email address, made by a teacher. It lives as long as the student is in a class.
create table public.cards (student uuid primary key references auth.users on delete cascade, at timestamptz not null default now());
-- ---------- who runs the site and sells it. One row, written once in the SQL editor
create table public.owners (person uuid primary key references auth.users on delete cascade);
do $$ declare t text; begin foreach t in array array['homework', 'handed', 'cards', 'owners'] loop
  execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t); end loop; end $$;

create function public.add_homework(class uuid, ref text, title text, body text, n int, ex int, due date) returns uuid language plpgsql security definer set search_path = '' as $$
declare k uuid;
begin
  perform public.must(public.can_see(add_homework.class) and add_homework.due between current_date - 1 and current_date + 400 and (select count(*) from public.homework h where h.class = add_homework.class) < 500);
  insert into public.homework (class, ref, title, body, n, ex, due) values (add_homework.class, add_homework.ref, left(public.one_line(add_homework.title), 80), add_homework.body, add_homework.n, add_homework.ex, add_homework.due) returning homework.id into k; return k;
end $$;
create function public.drop_homework(homework uuid) returns void language plpgsql security definer set search_path = '' as $$
begin perform public.must((select public.can_see(h.class) from public.homework h where h.id = drop_homework.homework)); delete from public.homework h where h.id = drop_homework.homework; end $$;
-- The newest 30 of a class. done: only students who are still in it
create function public.class_homework(class uuid) returns table (id uuid, ref text, title text, n int, ex int, due date, done jsonb) language sql stable security definer set search_path = '' as $$
  select h.id, h.ref, h.title, h.n, h.ex, h.due, (select coalesce(jsonb_agg(jsonb_build_object('student', d.student, 'parts', d.parts, 'a', d.a, 'day', d.day)), '[]'::jsonb)
    from (select x.student, count(*) parts, round(avg(x.a)) a, max(x.day) as day from public.handed x join public.members m on m.student = x.student and m.class = h.class where x.homework = h.id and x.part <= h.n group by x.student) d)
  from public.homework h where h.class = class_homework.class and public.can_see(h.class) order by h.due desc, h.at desc limit 30;
$$;
-- What the student still sees: up to 14 days late
create function public.my_homework() returns table (id uuid, class uuid, class_name text, ref text, title text, body text, n int, ex int, due date, parts int[]) language sql stable security definer set search_path = '' as $$
  select h.id, c.id, c.name, h.ref, h.title, h.body, h.n, h.ex, h.due, (select coalesce(array_agg(x.part), '{}') from public.handed x where x.homework = h.id and x.student = m.student)
  from public.members m join public.classes c on c.id = m.class join public.homework h on h.class = c.id where m.student = auth.uid() and h.due >= current_date - 14 and h.due >= m.at::date order by h.due, h.at limit 100;
$$;
-- Never an error for homework that is gone meanwhile: the student's device would try again for ever
create function public.hand_in(homework uuid, part int, a int, day date) returns void language sql security definer set search_path = '' as $$
  insert into public.handed as x (homework, student, part, a, day) select h.id, auth.uid(), hand_in.part, greatest(0, least(100, hand_in.a)), greatest(current_date - 30, least(current_date + 1, hand_in.day))
  from public.homework h join public.members m on m.class = h.class and m.student = auth.uid() where h.id = hand_in.homework and hand_in.part between 1 and h.n
  on conflict (homework, student, part) do update set a = greatest(x.a, excluded.a), day = least(x.day, excluded.day);
$$;

-- ---------- cards. The accounts themselves are made by functions/cards, which asks here first
create function public.may_add(class uuid, n int) returns text language plpgsql stable security definer set search_path = '' as $$
declare o uuid := (select c.school from public.classes c where c.id = may_add.class);
begin
  if not public.can_see(may_add.class) or may_add.n not between 1 and 60 then return 'no'; end if;
  if public.used_by(o) + may_add.n > public.seats_of(o) or (select count(*) from public.members m where m.class = may_add.class) + may_add.n > 200 then return 'seats'; end if;
  return '';
end $$;
create function public.may_renew(class uuid, student uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select public.can_see(may_renew.class) and exists (select 1 from public.members m join public.cards c on c.student = m.student where m.class = may_renew.class and m.student = may_renew.student);
$$;
create function public.place_card(class uuid, student uuid, name text) returns text language plpgsql security definer set search_path = '' as $$
declare o uuid := (select c.school from public.classes c where c.id = place_card.class);
begin
  perform 1 from public.schools s where s.id = o for update;
  if o is null or public.used_by(o) >= public.seats_of(o) then return 'seats'; end if;
  insert into public.cards (student) values (place_card.student); insert into public.members (class, student, name) values (place_card.class, place_card.student, public.one_line(place_card.name)); return '';
end $$;
-- A card that is in no class any more is deleted, with everything the child did
create function public.card_left() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.cards c where c.student = old.student) and not exists (select 1 from public.members m where m.student = old.student) then delete from auth.users u where u.id = old.student; end if;
  return null;
end $$;
create trigger card_left after delete on public.members for each row execute function public.card_left();
create function public.class_cards(class uuid) returns setof uuid language sql stable security definer set search_path = '' as $$
  select m.student from public.members m join public.cards c on c.student = m.student where m.class = class_cards.class and public.can_see(class_cards.class);
$$;

-- ---------- the owner's page
create function public.is_owner() returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.owners o where o.person = auth.uid()) $$;
create function public.all_schools() returns table (id uuid, name text, seats int, until date, used int, teachers int, active int, contact text, since date) language sql stable security definer set search_path = '' as $$
  select s.id, s.name, s.seats, s.until, public.used_by(s.id), (select count(*)::int from public.staff x where x.school = s.id),
    (select count(distinct m.student)::int from public.classes c join public.members m on m.class = c.id join public.saves v on v.student = m.student where c.school = s.id and v.at > now() - interval '7 days'),
    (select u.email::text from public.staff x join auth.users u on u.id = x.person where x.school = s.id and x.role = 'admin' order by x.at limit 1), s.at::date
  from public.schools s where public.is_owner() order by s.at desc limit 1000;
$$;
create function public.set_seats(school uuid, seats int, until date) returns void language plpgsql security definer set search_path = '' as $$
begin perform public.must(public.is_owner()); update public.schools s set seats = set_seats.seats, until = set_seats.until where s.id = set_seats.school; end $$;

-- ---------- reminders know the homework too, and a card has no address to write to
drop function public.due_reminders(timestamptz);
create function public.due_reminders(moment timestamptz default now()) returns table (student uuid, email text, mail boolean, stop uuid, words int, ignored int, devices jsonb, homework text)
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
  select p.student, u.email::text, p.mail and not exists (select 1 from public.cards c where c.student = p.student), p.stop,
    (select count(*)::int from (select jsonb_object_keys(p.b) union select e.key from jsonb_each(p.w) e where e.value ->> 'due' <= p.today::text) x), p.n,
    coalesce((select jsonb_agg(jsonb_build_object('endpoint', d.endpoint, 'p256dh', d.p256dh, 'auth', d.auth)) from public.devices d where d.student = p.student), '[]'::jsonb),
    (select case h.due - p.today when 0 then 'today' else 'tomorrow' end from public.members mm join public.homework h on h.class = mm.class where mm.student = p.student and h.due between p.today and p.today + 1
      and (select count(*) from public.handed x where x.homework = h.id and x.student = p.student) < h.n order by h.due limit 1)
  from picked p join marked m on m.student = p.student join auth.users u on u.id = p.student;
$$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any (array['add_homework', 'drop_homework', 'class_homework', 'my_homework', 'hand_in', 'may_add', 'may_renew', 'place_card', 'card_left', 'class_cards', 'is_owner', 'all_schools', 'set_seats', 'due_reminders']) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('place_card', 'due_reminders') then execute format('grant execute on function %s to service_role', f.sig);
    elsif f.proname <> 'card_left' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop; end $$;
