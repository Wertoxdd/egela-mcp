-- Latido: consulta mínima para que el plan gratuito no pause el proyecto extractor (sus funciones no usan la base de datos, así que sin esto se pausaría aunque se use).
-- Solo devuelve 1. No lee ni escribe ninguna tabla. La llama .github/workflows/latido.yml.
create or replace function public.latido()
returns integer
language sql
stable
security invoker
set search_path = ''
as $$ select 1 $$;

revoke all on function public.latido() from public;
grant execute on function public.latido() to anon, authenticated;
