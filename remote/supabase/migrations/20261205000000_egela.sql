-- egela remoto: esquema inicial.
--
-- Principios:
--   * Los tokens de eGela viven cifrados en un esquema `private` que la API REST no expone.
--   * Las Edge Functions acceden con el rol `egela_app`, que solo tiene permisos sobre este esquema.
--   * RLS además filtra por el usuario de la petición (`app.user_id`), aunque el código ya lo haga.

create schema if not exists private;
revoke all on schema private from public;
revoke all on schema private from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Rol de las Edge Functions (la contraseña se pone a mano, ver remote/README.md)
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'egela_app') then
    create role egela_app login noinherit nobypassrls;
  end if;
end
$$;

grant usage on schema private to egela_app;

-- ---------------------------------------------------------------------------
-- Vinculaciones: un token de eGela cifrado por usuario
-- ---------------------------------------------------------------------------
create table if not exists private.egela_links (
  user_id         uuid primary key references auth.users (id) on delete cascade,
  moodle_userid   bigint not null unique,          -- un usuario de eGela, una sola cuenta
  moodle_fullname text,
  ciphertext      bytea not null,                  -- AES-256-GCM (incluye la etiqueta)
  iv              bytea not null,                  -- 12 bytes, aleatorio por cifrado
  key_version     integer not null,
  created_at      timestamptz not null default now(),
  expires_at      timestamptz not null default now() + interval '30 days',  -- caducidad absoluta
  last_used_at    timestamptz,
  constraint iv_len check (octet_length(iv) = 12)
);

alter table private.egela_links enable row level security;
alter table private.egela_links force row level security;

-- Solo la fila del usuario indicado en la transacción con set_config('app.user_id', ...).
drop policy if exists egela_links_own on private.egela_links;
create policy egela_links_own on private.egela_links
  for all to egela_app
  using (user_id = nullif(current_setting('app.user_id', true), '')::uuid)
  with check (user_id = nullif(current_setting('app.user_id', true), '')::uuid);

grant select, insert, update, delete on private.egela_links to egela_app;

-- ---------------------------------------------------------------------------
-- Límites de peticiones
-- ---------------------------------------------------------------------------
create table if not exists private.rate_limits (
  bucket       text not null,
  window_start timestamptz not null,
  count        integer not null default 0,
  primary key (bucket, window_start)
);

alter table private.rate_limits enable row level security;
alter table private.rate_limits force row level security;
drop policy if exists rate_limits_app on private.rate_limits;
create policy rate_limits_app on private.rate_limits for all to egela_app using (true) with check (true);
grant select, insert, update on private.rate_limits to egela_app;

create or replace function private.rate_hit(p_bucket text, p_window interval, p_limit integer)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  w timestamptz := date_bin(p_window, now(), timestamptz '2000-01-01');
  c integer;
begin
  insert into private.rate_limits as r (bucket, window_start, count)
  values (p_bucket, w, 1)
  on conflict (bucket, window_start) do update set count = r.count + 1
  returning r.count into c;
  return c <= p_limit;
end
$$;

revoke all on function private.rate_hit(text, interval, integer) from public;
grant execute on function private.rate_hit(text, interval, integer) to egela_app;

-- ---------------------------------------------------------------------------
-- Borrado de cuenta (usuario de Auth + vinculación, en cascada)
-- ---------------------------------------------------------------------------
create or replace function private.delete_own_user()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := nullif(current_setting('app.user_id', true), '')::uuid;
begin
  if uid is null then
    raise exception 'app.user_id no establecido';
  end if;
  delete from auth.users where id = uid;
end
$$;

revoke all on function private.delete_own_user() from public;
grant execute on function private.delete_own_user() to egela_app;

-- ---------------------------------------------------------------------------
-- Registro solo con correo de la UPV/EHU (hook "before user created" de Auth)
-- ---------------------------------------------------------------------------
create or replace function public.hook_restrict_signup(event jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  email text := lower(coalesce(event -> 'user' ->> 'email', ''));
  domain text := split_part(email, '@', 2);
begin
  if domain not in ('ehu.eus', 'ikasle.ehu.eus') then
    return jsonb_build_object(
      'error', jsonb_build_object(
        'http_code', 403,
        'message', 'Solo se admiten correos de la UPV/EHU (@ehu.eus o @ikasle.ehu.eus).'
      )
    );
  end if;
  return '{}'::jsonb;
end
$$;

revoke all on function public.hook_restrict_signup(jsonb) from public, anon, authenticated;
grant execute on function public.hook_restrict_signup(jsonb) to supabase_auth_admin;

-- ---------------------------------------------------------------------------
-- Limpieza diaria: vinculaciones caducadas y contadores viejos
-- ---------------------------------------------------------------------------
-- FORCE RLS también afecta al propietario (postgres, que ejecuta pg_cron):
-- solo puede borrar lo caducado, nunca leer tokens.
drop policy if exists egela_links_cleanup on private.egela_links;
create policy egela_links_cleanup on private.egela_links
  for delete to postgres using (expires_at < now());
drop policy if exists rate_limits_cleanup on private.rate_limits;
create policy rate_limits_cleanup on private.rate_limits
  for delete to postgres using (window_start < now() - interval '2 days');

create extension if not exists pg_cron;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'egela-limpieza') then
    perform cron.unschedule('egela-limpieza');
  end if;
  perform cron.schedule(
    'egela-limpieza',
    '17 3 * * *',
    $job$
      delete from private.egela_links where expires_at < now();
      delete from private.rate_limits where window_start < now() - interval '2 days';
    $job$
  );
end
$$;
