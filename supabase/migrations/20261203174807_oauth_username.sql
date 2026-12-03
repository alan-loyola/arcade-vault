create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta_name text := new.raw_user_meta_data ->> 'username';
  base text;
  candidate text;
  attempt int := 0;
begin
  -- Registro por correo: el nombre viene validado desde signUp.
  if meta_name is not null then
    insert into public.profiles (id, username) values (new.id, meta_name);
    return new;
  end if;
  -- OAuth: base saneada a partir de user_name / preferred_username / correo.
  base := regexp_replace(
    coalesce(
      new.raw_user_meta_data ->> 'user_name',
      new.raw_user_meta_data ->> 'preferred_username',
      split_part(new.email, '@', 1)
    ),
    '[^A-Za-z0-9_]', '', 'g'
  );
  base := left(base, 8);
  if length(base) < 3 then base := 'jugador'; end if;
  loop
    candidate := base || '_' || left(md5(new.id::text || attempt::text), 3);
    exit when not exists (
      select 1 from public.profiles where lower(username) = lower(candidate)
    );
    attempt := attempt + 1;
  end loop;
  insert into public.profiles (id, username) values (new.id, candidate);
  return new;
end;
$$;
