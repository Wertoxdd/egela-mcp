-- Pruebas de las barreras de la base de datos. Cada bloque falla con una excepción si algo va mal.
\set ON_ERROR_STOP on
insert into auth.users values ('11111111-1111-4111-8111-111111111111', 'a@ikasle.ehu.eus'),
                              ('22222222-2222-4222-8222-222222222222', 'b@ikasle.ehu.eus');
set role egela_app;

-- A guarda su fila
begin; select set_config('app.user_id', '11111111-1111-4111-8111-111111111111', true);
insert into private.egela_links (user_id, moodle_userid, ciphertext, iv, key_version)
values ('11111111-1111-4111-8111-111111111111', 7, '\x00', '\x000102030405060708090a0b', 1);
commit;

-- B no ve la fila de A
begin; select set_config('app.user_id', '22222222-2222-4222-8222-222222222222', true);
do $$ begin if (select count(*) from private.egela_links) <> 0 then raise exception 'FALLO: B ve filas de A'; end if; end $$;
commit;

-- Sin app.user_id no se ve nada
do $$ begin if (select count(*) from private.egela_links) <> 0 then raise exception 'FALLO: sin usuario se ven filas'; end if; end $$;

-- B no puede escribir una fila a nombre de A
do $$ begin
  perform set_config('app.user_id', '22222222-2222-4222-8222-222222222222', true);
  begin
    insert into private.egela_links (user_id, moodle_userid, ciphertext, iv, key_version)
    values ('11111111-1111-4111-8111-111111111111', 8, '\x00', '\x000102030405060708090a0b', 1);
    raise exception 'FALLO: B escribió a nombre de A';
  exception when insufficient_privilege then null;
  end;
end $$;

-- B no puede borrar ni modificar la fila de A
begin; select set_config('app.user_id', '22222222-2222-4222-8222-222222222222', true);
delete from private.egela_links where user_id = '11111111-1111-4111-8111-111111111111';
update private.egela_links set moodle_userid = 99;
commit;
begin; select set_config('app.user_id', '11111111-1111-4111-8111-111111111111', true);
do $$ begin if (select moodle_userid from private.egela_links) <> 7 then raise exception 'FALLO: B tocó la fila de A'; end if; end $$;
commit;

-- El mismo id de Moodle no puede vincularse a otra cuenta (aunque no la vea)
do $$ begin
  perform set_config('app.user_id', '22222222-2222-4222-8222-222222222222', true);
  begin
    insert into private.egela_links (user_id, moodle_userid, ciphertext, iv, key_version)
    values ('22222222-2222-4222-8222-222222222222', 7, '\x00', '\x000102030405060708090a0b', 1);
    raise exception 'FALLO: id de Moodle duplicado aceptado';
  exception when unique_violation then null;
  end;
end $$;

-- IV de longitud incorrecta rechazado
do $$ begin
  perform set_config('app.user_id', '22222222-2222-4222-8222-222222222222', true);
  begin
    insert into private.egela_links (user_id, moodle_userid, ciphertext, iv, key_version)
    values ('22222222-2222-4222-8222-222222222222', 9, '\x00', '\x00', 1);
    raise exception 'FALLO: IV corto aceptado';
  exception when check_violation then null;
  end;
end $$;

-- egela_app no puede leer auth.users
do $$ begin
  begin perform 1 from auth.users; raise exception 'FALLO: egela_app lee auth.users';
  exception when insufficient_privilege then null; end;
end $$;

-- Límite de peticiones
do $$ declare ok boolean; begin
  for i in 1..3 loop ok := private.rate_hit('t', '1 minute', 3); end loop;
  if not ok then raise exception 'FALLO: límite demasiado pronto'; end if;
  if private.rate_hit('t', '1 minute', 3) then raise exception 'FALLO: límite no aplicado'; end if;
end $$;

-- Borrar la cuenta de A elimina el usuario y su vinculación (en cascada)
begin; select set_config('app.user_id', '11111111-1111-4111-8111-111111111111', true);
select private.delete_own_user();
commit;
reset role;
do $$ begin
  if exists (select 1 from auth.users where id = '11111111-1111-4111-8111-111111111111') then raise exception 'FALLO: usuario no borrado'; end if;
  if exists (select 1 from private.egela_links) then raise exception 'FALLO: vinculación no borrada'; end if;
end $$;

-- anon y authenticated no tienen acceso al esquema privado
set role authenticated;
do $$ begin
  begin perform 1 from private.egela_links; raise exception 'FALLO: authenticated accede a private';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- El hook de registro
do $$ begin
  if public.hook_restrict_signup('{"user":{"email":"x@gmail.com"}}') ? 'error' is not true then raise exception 'FALLO: gmail aceptado'; end if;
  if public.hook_restrict_signup('{"user":{"email":"x@ehu.eus.evil.com"}}') ? 'error' is not true then raise exception 'FALLO: dominio falso aceptado'; end if;
  if public.hook_restrict_signup('{"user":{"email":"X@IKASLE.EHU.EUS"}}') ? 'error' then raise exception 'FALLO: ikasle rechazado'; end if;
  if public.hook_restrict_signup('{"user":{"email":"p@ehu.eus"}}') ? 'error' then raise exception 'FALLO: ehu rechazado'; end if;
end $$;

-- Tarea de limpieza programada
do $$ begin if not exists (select 1 from cron.job where jobname = 'egela-limpieza') then raise exception 'FALLO: sin limpieza'; end if; end $$;

select 'TODAS LAS PRUEBAS SQL OK' as resultado;

-- Latido: solo devuelve 1 y lo puede llamar anon
set role anon;
do $$ begin if public.latido() <> 1 then raise exception 'FALLO: latido'; end if; end $$;
do $$ begin
  begin perform 1 from private.egela_links; raise exception 'FALLO: anon accede a private';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'LATIDO OK' as resultado;
