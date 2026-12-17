-- Extensions and shared helper functions used by every later migration.

create extension if not exists pgcrypto with schema extensions;
create extension if not exists citext with schema extensions;
create extension if not exists btree_gist with schema extensions;

-- Maintains updated_at on every table that has the column.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

comment on function public.set_updated_at() is 'Trigger function: sets updated_at = now() on UPDATE.';

-- Rejects UPDATE/DELETE on append-only tables (audit, history, consent ledgers).
create or replace function public.prevent_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'table %.% is append-only', tg_table_schema, tg_table_name
    using errcode = 'insufficient_privilege';
end;
$$;

comment on function public.prevent_mutation() is 'Trigger function: makes a table append-only.';
