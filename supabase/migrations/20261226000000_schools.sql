-- School > staff > classes > students. A teacher alone is a school with one person.
-- Admins see every class of their school and manage its staff. Teachers see the classes they teach. Nobody sees another school.
-- A student joins a class by choice and can leave at any time. What the staff can see of a student: class_report, nothing else.
create table public.schools (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 80),
  -- What the school has paid for. Only the owner of the site changes these two, in the SQL editor. After "until" the free number counts again; nobody is thrown out.
  seats int not null default 30 check (seats >= 0), until date,
  at timestamptz not null default now()
);
create table public.staff (
  school uuid not null references public.schools on delete cascade,
  person uuid not null references auth.users on delete cascade,
  role text not null check (role in ('admin', 'teacher')),
  name text not null check (length(name) between 1 and 40),
  at timestamptz not null default now(),
  primary key (school, person)
);
create index on public.staff (person);
-- An invitation counts for one email address, so a link that is passed on opens nothing
create table public.invites (
  school uuid not null references public.schools on delete cascade,
  email text not null check (length(email) between 5 and 200 and email = lower(email)),
  role text not null check (role in ('admin', 'teacher')),
  at timestamptz not null default now(),
  primary key (school, email)
);
create index on public.invites (email);
create table public.classes (
  id uuid primary key default gen_random_uuid(),
  school uuid not null references public.schools on delete cascade,
  name text not null check (length(name) between 1 and 60),
  code text not null unique,
  at timestamptz not null default now(),
  unique (id, school)
);
create index on public.classes (school);
-- Who teaches a class: one or more of the same school. A teacher who leaves the school leaves its classes, the classes stay
create table public.teaches (
  class uuid not null, school uuid not null, person uuid not null,
  primary key (class, person),
  foreign key (class, school) references public.classes (id, school) on delete cascade,
  foreign key (school, person) references public.staff (school, person) on delete cascade
);
create index on public.teaches (school, person);
create table public.members (
  class uuid not null references public.classes on delete cascade,
  student uuid not null references auth.users on delete cascade,
  name text not null check (length(name) between 1 and 40),     -- as the student wants to be called in this class
  at timestamptz not null default now(),
  primary key (class, student)
);
create index on public.members (student);
-- Closed: everything goes through the functions
do $$ declare t text; begin foreach t in array array['schools', 'staff', 'invites', 'classes', 'teaches', 'members'] loop
  execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t); end loop; end $$;

-- A school always has an admin. Without any staff it is gone, with its classes
create function public.staff_left() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.schools s where s.id = old.school) then return null; end if;
  if not exists (select 1 from public.staff s where s.school = old.school) then delete from public.schools s where s.id = old.school;
  elsif not exists (select 1 from public.staff s where s.school = old.school and s.role = 'admin') then
    update public.staff s set role = 'admin' where s.school = old.school and s.person = (select x.person from public.staff x where x.school = old.school order by x.at limit 1);
  end if;
  return null;
end $$;
create trigger staff_left after delete on public.staff for each row execute function public.staff_left();

-- ---------- who may do what
create function public.is_staff(school uuid) returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.staff s where s.school = is_staff.school and s.person = auth.uid()) $$;
create function public.is_admin(school uuid) returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.staff s where s.school = is_admin.school and s.person = auth.uid() and s.role = 'admin') $$;
create function public.can_see(class uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.teaches t where t.class = can_see.class and t.person = auth.uid()) or exists (select 1 from public.classes c where c.id = can_see.class and public.is_admin(c.school)) $$;
create function public.must(ok boolean) returns void language plpgsql immutable set search_path = '' as $$ begin if ok is not true then raise exception 'not allowed' using errcode = 'P0403'; end if; end $$;
create function public.one_line(t text) returns text language sql immutable set search_path = '' as $$ select trim(regexp_replace(regexp_replace(coalesce(t, ''), '[[:cntrl:]]', ' ', 'g'), '\s+', ' ', 'g')) $$;
create function public.seats_of(school uuid) returns int language sql stable security definer set search_path = '' as $$ select case when s.until is null or s.until >= current_date then s.seats else 30 end from public.schools s where s.id = seats_of.school $$;
create function public.used_by(school uuid) returns int language sql stable security definer set search_path = '' as $$ select count(distinct m.student)::int from public.members m join public.classes c on c.id = m.class where c.school = used_by.school $$;

-- ---------- the school and its staff
create function public.make_school(name text, me text) returns uuid language plpgsql security definer set search_path = '' as $$
declare s uuid;
begin
  perform public.must(auth.uid() is not null and (select count(*) from public.staff x where x.person = auth.uid() and x.role = 'admin') < 5);
  insert into public.schools (name) values (public.one_line(make_school.name)) returning schools.id into s;
  insert into public.staff (school, person, role, name) values (s, auth.uid(), 'admin', public.one_line(me)); return s;
end $$;
create function public.my_schools() returns table (id uuid, name text, role text, seats int, used int, until date) language sql stable security definer set search_path = '' as $$
  select s.id, s.name, x.role, public.seats_of(s.id), public.used_by(s.id), s.until from public.staff x join public.schools s on s.id = x.school where x.person = auth.uid() order by x.at;
$$;
create function public.my_invites() returns table (id uuid, name text) language sql stable security definer set search_path = '' as $$
  select s.id, s.name from auth.users u join public.invites i on i.email = lower(u.email) join public.schools s on s.id = i.school where u.id = auth.uid() and u.email_confirmed_at is not null order by i.at;
$$;
create function public.answer_invite(school uuid, me text, yes boolean) returns void language plpgsql security definer set search_path = '' as $$
declare r text;
begin
  delete from public.invites i using auth.users u where i.school = answer_invite.school and u.id = auth.uid() and u.email_confirmed_at is not null and i.email = lower(u.email) returning i.role into r;
  perform public.must(r is not null);
  if yes then insert into public.staff (school, person, role, name) values (answer_invite.school, auth.uid(), r, public.one_line(me)) on conflict do nothing; end if;
end $$;
create function public.invite(school uuid, email text, role text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.must(public.is_admin(invite.school) and (select count(*) from public.invites i where i.school = invite.school) < 200);
  insert into public.invites as i (school, email, role) values (invite.school, lower(trim(invite.email)), invite.role) on conflict on constraint invites_pkey do update set role = excluded.role;
end $$;
create function public.drop_invite(school uuid, email text) returns void language plpgsql security definer set search_path = '' as $$
begin perform public.must(public.is_admin(drop_invite.school)); delete from public.invites i where i.school = drop_invite.school and i.email = drop_invite.email; end $$;
-- Admins also see the addresses and the open invitations, so that they know who is who
create function public.staff_list(school uuid) returns table (person uuid, name text, role text, email text, open boolean) language sql stable security definer set search_path = '' as $$
  select s.person, s.name, s.role, case when public.is_admin(s.school) then u.email::text end, false from public.staff s join auth.users u on u.id = s.person where s.school = staff_list.school and public.is_staff(s.school)
  union all select null, null, i.role, i.email, true from public.invites i where i.school = staff_list.school and public.is_admin(i.school) order by 5, 2, 4;
$$;
create function public.set_role(school uuid, person uuid, role text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.schools s where s.id = set_role.school for update;      -- two admins at the same moment
  perform public.must(public.is_admin(set_role.school) and (set_role.role = 'admin' or exists (select 1 from public.staff s where s.school = set_role.school and s.role = 'admin' and s.person <> set_role.person)));
  update public.staff s set role = set_role.role where s.school = set_role.school and s.person = set_role.person;
end $$;
-- An admin removes anyone, everyone else only themselves
create function public.remove_staff(school uuid, person uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.schools s where s.id = remove_staff.school for update;
  perform public.must(public.is_admin(remove_staff.school) or remove_staff.person = auth.uid());
  delete from public.staff s where s.school = remove_staff.school and s.person = remove_staff.person;
end $$;

-- ---------- classes
-- Codes without letters and digits that look alike: no I, L, O, 0, 1
create function public.make_class(school uuid, name text) returns uuid language plpgsql security definer set search_path = '' as $$
declare c text; k uuid; abc constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; b bytea;
begin
  perform public.must(public.is_staff(make_class.school) and (select count(*) from public.classes x where x.school = make_class.school) < 1000);
  loop
    b := extensions.gen_random_bytes(6); c := '';
    for i in 0..5 loop c := c || substr(abc, get_byte(b, i) % 31 + 1, 1); end loop;
    begin
      insert into public.classes (school, name, code) values (make_class.school, public.one_line(make_class.name), c) returning classes.id into k; exit;
    exception when unique_violation then null; end;
  end loop;
  insert into public.teaches (class, school, person) values (k, make_class.school, auth.uid()); return k;
end $$;
-- active: students who practised in the last 7 days
create function public.my_classes(school uuid) returns table (id uuid, name text, code text, students int, active int, teachers text[]) language sql stable security definer set search_path = '' as $$
  select c.id, c.name, c.code, (select count(*)::int from public.members m where m.class = c.id),
    (select count(*)::int from public.members m join public.saves s on s.student = m.student where m.class = c.id and exists (select 1 from jsonb_object_keys(public.obj(s.data -> 'game' -> 'days')) k where k > (current_date - 7)::text and k <= (current_date + 1)::text)),
    (select coalesce(array_agg(s.name order by s.name), '{}') from public.teaches t join public.staff s on s.school = t.school and s.person = t.person where t.class = c.id)
  from public.classes c where c.school = my_classes.school and public.can_see(c.id) order by lower(c.name), c.at;
$$;
create function public.end_class(class uuid) returns void language plpgsql security definer set search_path = '' as $$
begin perform public.must(public.can_see(end_class.class)); delete from public.classes c where c.id = end_class.class; end $$;
create function public.class_staff(class uuid) returns table (person uuid, name text, teaches boolean) language sql stable security definer set search_path = '' as $$
  select s.person, s.name, exists (select 1 from public.teaches t where t.class = c.id and t.person = s.person) from public.classes c join public.staff s on s.school = c.school where c.id = class_staff.class and public.can_see(c.id) order by lower(s.name);
$$;
create function public.set_teacher(class uuid, person uuid, yes boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.must(public.can_see(set_teacher.class));
  if yes then insert into public.teaches (class, school, person) select c.id, c.school, set_teacher.person from public.classes c where c.id = set_teacher.class on conflict do nothing;      -- someone of another school: refused by the table
  else delete from public.teaches t where t.class = set_teacher.class and t.person = set_teacher.person; end if;
end $$;
create function public.remove_student(class uuid, student uuid) returns void language plpgsql security definer set search_path = '' as $$
begin perform public.must(public.can_see(remove_student.class)); delete from public.members m where m.class = remove_student.class and m.student = remove_student.student; end $$;
-- All that the staff can see of a student: the name, points, the last weeks, the last 20 results, the missed words
create function public.class_report(class uuid) returns table (student uuid, name text, points jsonb, days jsonb, log jsonb, words jsonb) language sql stable security definer set search_path = '' as $$
  select m.student, m.name, s.g -> 'points',
    (select coalesce(jsonb_object_agg(d.key, d.value), '{}'::jsonb) from jsonb_each(public.obj(s.g -> 'days')) d where d.key >= (current_date - 35)::text),
    coalesce(jsonb_path_query_array(s.g -> 'log', '$[last - 19 to last]'), '[]'::jsonb),
    (select coalesce(jsonb_agg(left(k, 20)), '[]'::jsonb) from (select jsonb_object_keys(s.b) k limit 300) w)
  from public.members m
  left join lateral (select public.obj(x.data -> 'game') g, public.obj(x.data -> 'book') b from public.saves x where x.student = m.student) s on true
  where m.class = class_report.class and public.can_see(class_report.class) order by lower(m.name);
$$;

-- ---------- students
-- What a code belongs to, so that a student sees it before joining
create function public.find_class(code text) returns table (id uuid, name text, school text) language sql stable security definer set search_path = '' as $$
  select c.id, c.name, s.name from public.classes c join public.schools s on s.id = c.school where c.code = upper(find_class.code) and auth.uid() is not null;
$$;
-- A student in two classes of a school takes one seat
create function public.join_class(code text, name text) returns text language plpgsql security definer set search_path = '' as $$
declare c uuid; o uuid;
begin
  perform public.must(auth.uid() is not null);
  select x.id, x.school into c, o from public.classes x where x.code = upper(join_class.code); if c is null then return 'code'; end if;
  perform 1 from public.schools s where s.id = o for update;      -- two students and one seat
  if not exists (select 1 from public.members m join public.classes x on x.id = m.class where x.school = o and m.student = auth.uid()) and public.used_by(o) >= public.seats_of(o) then return 'seats'; end if;
  if not exists (select 1 from public.members m where m.class = c and m.student = auth.uid()) and
    ((select count(*) from public.members m where m.class = c) >= 200 or (select count(*) from public.members m where m.student = auth.uid()) >= 20) then return 'seats'; end if;
  insert into public.members (class, student, name) values (c, auth.uid(), public.one_line(join_class.name)) on conflict (class, student) do update set name = excluded.name;
  return '';
end $$;
create function public.my_groups() returns table (id uuid, name text, school text, me text) language sql stable security definer set search_path = '' as $$
  select c.id, c.name, s.name, m.name from public.members m join public.classes c on c.id = m.class join public.schools s on s.id = c.school where m.student = auth.uid() order by m.at;
$$;
create function public.leave_class(class uuid) returns void language sql security definer set search_path = '' as $$
  delete from public.members m where m.class = leave_class.class and m.student = auth.uid();
$$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any (array['staff_left', 'is_staff', 'is_admin', 'can_see', 'must', 'one_line', 'seats_of', 'used_by',
    'make_school', 'my_schools', 'my_invites', 'answer_invite', 'invite', 'drop_invite', 'staff_list', 'set_role', 'remove_staff', 'make_class', 'my_classes', 'end_class', 'class_staff', 'set_teacher', 'remove_student', 'class_report', 'find_class', 'join_class', 'my_groups', 'leave_class']) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname not in ('staff_left', 'is_staff', 'is_admin', 'can_see', 'must', 'one_line', 'seats_of', 'used_by') then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop; end $$;
