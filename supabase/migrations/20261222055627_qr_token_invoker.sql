-- regenerate_qr_token without SECURITY DEFINER (advisor:
-- authenticated_security_definer_function_executable).
--
-- Any UPDATE of tables.qr_token is replaced by a fresh random token, so nobody
-- (admins included) can choose a guessable token. Inserts already get the
-- random default: authenticated has no insert grant on qr_token. RLS on tables decides who
-- may write at all (admins of that restaurant only).

create function private.tables_fresh_qr_token()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.qr_token is distinct from old.qr_token then
    new.qr_token := private.new_token();
  end if;
  return new;
end;
$$;
revoke all on function private.tables_fresh_qr_token() from public, anon, authenticated;

create trigger tables_fresh_qr_token
  before update of qr_token on public.tables
  for each row execute function private.tables_fresh_qr_token();

grant update (qr_token) on table public.tables to authenticated;

create or replace function public.regenerate_qr_token(p_table_id uuid)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_token text;
begin
  -- The value is ignored: the trigger above assigns a new random token.
  update public.tables t
     set qr_token = 'regenerate'
   where t.id = p_table_id
  returning t.qr_token into v_token;
  if v_token is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return v_token;
end;
$$;
revoke all on function public.regenerate_qr_token(uuid) from public, anon;
grant execute on function public.regenerate_qr_token(uuid) to authenticated;
