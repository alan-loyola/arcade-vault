-- Es la función de un event trigger: se dispara por DDL, no necesita ser invocable por la API.
revoke execute on function public.rls_auto_enable() from public;
revoke execute on function public.rls_auto_enable() from anon;
revoke execute on function public.rls_auto_enable() from authenticated;
