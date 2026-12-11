-- eGela MCP (Vercel + Neon): esquema inicial.
-- Se ejecuta con el rol propietario de la base de datos (en Neon, neondb_owner).

create extension if not exists pgcrypto;

-- Rol sin privilegios de propietario: las operaciones por usuario se hacen con
-- SET LOCAL ROLE egela_app, así que la RLS se aplica aunque la conexión sea del propietario.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'egela_app') then
    create role egela_app nologin;
  end if;
end $$;
grant egela_app to current_user;

create table users (
  id uuid primary key default gen_random_uuid(),
  moodle_userid bigint not null unique,
  created_at timestamptz not null default now()
);

create table egela_links (
  user_id uuid primary key references users(id) on delete cascade,
  ciphertext bytea not null,
  iv bytea not null check (length(iv) = 12),
  key_version int not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create table oauth_clients (
  client_id text primary key,
  client_name text not null default '',
  redirect_uris text[] not null,
  created_at timestamptz not null default now()
);

create table oauth_codes (
  code_hash text primary key,
  client_id text not null references oauth_clients(client_id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  redirect_uri text not null,
  code_challenge text not null,
  resource text,
  expires_at timestamptz not null
);

-- kind: access | refresh | session. Solo se guarda el SHA-256 del valor.
create table oauth_tokens (
  token_hash text primary key,
  kind text not null check (kind in ('access', 'refresh', 'session')),
  family uuid not null,
  client_id text references oauth_clients(client_id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  expires_at timestamptz not null,
  revoked boolean not null default false,
  created_at timestamptz not null default now()
);
create index oauth_tokens_family on oauth_tokens(family);
create index oauth_tokens_user on oauth_tokens(user_id);

create table rate_limits (
  key text not null,
  window_start bigint not null,
  count int not null,
  primary key (key, window_start)
);

-- Segunda barrera: con el rol egela_app solo se ve la fila del usuario de la transacción.
alter table users enable row level security;
alter table users force row level security;
alter table egela_links enable row level security;
alter table egela_links force row level security;

create policy app_own_user on users to egela_app
  using (id = nullif(current_setting('app.user_id', true), '')::uuid);
create policy app_own_link on egela_links to egela_app
  using (user_id = nullif(current_setting('app.user_id', true), '')::uuid)
  with check (user_id = nullif(current_setting('app.user_id', true), '')::uuid);

-- El propietario gestiona altas, OAuth y limpieza.
create policy owner_all_users on users to current_user using (true) with check (true);
create policy owner_all_links on egela_links to current_user using (true) with check (true);

grant select, delete on users to egela_app;
grant select, insert, update, delete on egela_links to egela_app;
