create table if not exists public.student_auth_links (
    auth_user_id uuid primary key references auth.users(id) on delete cascade,
    user_id bigint not null unique references public.users(id) on delete cascade,
    created_at timestamptz not null default now()
);

alter table public.student_auth_links enable row level security;
revoke all on table public.student_auth_links from public, anon, authenticated;
grant all on table public.student_auth_links to service_role;

create index if not exists users_username_lower_idx
    on public.users (lower(username))
    where username is not null;

create or replace function public.create_student_profile_from_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $create_student_profile_from_auth_user$
declare
    v_name text;
    v_username text;
    v_grade text;
    v_user_id bigint;
begin
    v_name := pg_catalog.btrim(coalesce(new.raw_user_meta_data ->> 'name', ''));
    v_username := pg_catalog.lower(pg_catalog.btrim(coalesce(new.raw_user_meta_data ->> 'username', '')));
    v_grade := pg_catalog.upper(pg_catalog.btrim(coalesce(new.raw_user_meta_data ->> 'grade', '')));

    if pg_catalog.length(v_name) < 2 or pg_catalog.length(v_name) > 100 then
        raise exception 'STUDENT_PROFILE_INVALID_NAME';
    end if;

    if v_username !~ '^[a-z0-9._-]{1,40}$' then
        raise exception 'STUDENT_PROFILE_INVALID_USERNAME';
    end if;

    if v_grade !~ '^(6|7|8|9|1|2|3)[A-D]$' then
        raise exception 'STUDENT_PROFILE_INVALID_GRADE';
    end if;

    perform pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtext('eduplan-student-username:' || v_username)
    );

    if exists (
        select 1
          from public.users as existing
         where pg_catalog.lower(existing.username) = v_username
    ) then
        raise exception 'STUDENT_PROFILE_USERNAME_ALREADY_EXISTS';
    end if;

    insert into public.users (
        name, username, psswd, grade, score, stars, hearts,
        class, rank, avatar_url
    )
    values (
        v_name, v_username, null, v_grade, 0, '0', '3',
        null, 'Dirt',
        'https://encrypted-tbn1.gstatic.com/images?q=tbn:ANd9GcS-55RgG38bJTopB10KrZknHMZMf94R5cEbUh8ZqWe8wiBmCyJE'
    )
    returning id into v_user_id;

    insert into public.student_auth_links (auth_user_id, user_id)
    values (new.id, v_user_id);

    return new;
end;
$create_student_profile_from_auth_user$;

revoke all on function public.create_student_profile_from_auth_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_student on auth.users;
create trigger on_auth_user_created_student
    after insert on auth.users
    for each row
    when ((new.raw_user_meta_data ->> 'account_type') = 'student')
    execute function public.create_student_profile_from_auth_user();
