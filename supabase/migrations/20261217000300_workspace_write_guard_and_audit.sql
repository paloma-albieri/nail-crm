-- Workspace write guard and generic update auditing (Phase 2, P2-01).
-- See docs/DATABASE_SCHEMA.md §5 and docs/BUSINESS_RULES.md BR-002, BR-111.

-- ---------------------------------------------------------------------------
-- can_write_workspace: owner of a workspace that is not suspended / pending deletion / deleted.
-- Used by every tenant UPDATE policy and by SECURITY DEFINER mutation functions.
-- ---------------------------------------------------------------------------
create or replace function public.can_write_workspace(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.workspace_members m
      join public.workspaces w on w.id = m.workspace_id
     where m.workspace_id = ws
       and m.user_id = (select auth.uid())
       and m.role = 'workspace_owner'
       and w.status in ('onboarding', 'active')
  );
$$;
comment on function public.can_write_workspace(uuid) is
  'True when the caller owns the workspace and it accepts writes (status onboarding or active).';
revoke all on function public.can_write_workspace(uuid) from public;
grant execute on function public.can_write_workspace(uuid) to authenticated;

-- Workspaces: owners may update only while the workspace accepts writes.
drop policy workspaces_update_owner on public.workspaces;
create policy workspaces_update_owner on public.workspaces for update to authenticated
  using ((select public.can_write_workspace(id)))
  with check ((select public.can_write_workspace(id)));

-- Country and currency become editable during onboarding (BR-010). Phase 3 locks currency once services exist (BR-011).
grant update (country_code, currency) on public.workspaces to authenticated;

-- ---------------------------------------------------------------------------
-- Generic audit for UPDATEs: records which columns changed (never their values).
-- TG_ARGV[0] = name of the column that holds the workspace id.
-- ---------------------------------------------------------------------------
create or replace function public.audit_row_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_changed text[];
  v_workspace uuid;
  v_uid uuid := auth.uid();
begin
  select coalesce(array_agg(n.key order by n.key), '{}')
    into v_changed
    from jsonb_each(to_jsonb(new)) n
   where n.key not in ('updated_at', 'version')
     and n.value is distinct from (to_jsonb(old) -> n.key);

  if coalesce(array_length(v_changed, 1), 0) = 0 then
    return new;
  end if;

  v_workspace := (to_jsonb(new) ->> tg_argv[0])::uuid;
  insert into public.audit_logs (workspace_id, actor_type, actor_id, action, target_type, target_id, metadata)
  values (
    v_workspace,
    (case when v_uid is null then 'system' else 'user' end)::public.audit_actor_type,
    v_uid,
    tg_table_name || '.updated',
    tg_table_name,
    v_workspace,
    jsonb_build_object('changed', v_changed)
  );
  return new;
end;
$$;
comment on function public.audit_row_update() is 'AFTER UPDATE trigger: appends an audit entry with the changed column names.';
revoke all on function public.audit_row_update() from public, anon, authenticated;

create trigger workspaces_audit_update after update on public.workspaces
  for each row execute function public.audit_row_update('id');

-- Optimistic concurrency helper: increments a "version" column on every update.
create or replace function public.bump_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.version := old.version + 1;
  return new;
end;
$$;
