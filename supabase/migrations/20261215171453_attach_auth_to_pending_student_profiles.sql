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
    v_has_password boolean;
    v_already_linked boolean;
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

    -- Reuse a profile created by the teacher as a placeholder, but never attach
    -- an Auth account to an already-active legacy or Auth-linked account.
    select existing.id, (existing.psswd is not null)
      into v_user_id, v_has_password
      from public.users as existing
     where pg_catalog.lower(existing.username) = v_username
     order by existing.id asc
     limit 1
     for update;

    if v_user_id is not null then
        select exists (
            select 1
              from public.student_auth_links as link
             where link.user_id = v_user_id
        ) into v_already_linked;

        if coalesce(v_has_password, false) or v_already_linked then
            raise exception 'STUDENT_PROFILE_USERNAME_ALREADY_EXISTS';
        end if;

        update public.users
           set name = v_name,
               grade = v_grade,
               updated_at = now()
         where id = v_user_id;
    else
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
    end if;

    insert into public.student_auth_links (auth_user_id, user_id)
    values (new.id, v_user_id);

    return new;
end;
$create_student_profile_from_auth_user$;

revoke all on function public.create_student_profile_from_auth_user() from public, anon, authenticated;
