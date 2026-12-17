-- Workspace creation (Phase 2, P2-05). See docs/API_CONTRACTS.md §3 createWorkspace.

create or replace function public.create_workspace(
  p_name text,
  p_country_code text,
  p_locale text,
  p_currency text,
  p_timezone text,
  p_description text default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_workspace_id uuid;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  -- MVP: one workspace per professional (solo nail designers). The schema supports more.
  if exists (select 1 from public.workspace_members where user_id = v_uid) then
    raise exception 'workspace limit reached' using errcode = 'P0001', hint = 'WORKSPACE_LIMIT';
  end if;

  insert into public.workspaces (name, slug, country_code, locale, currency, timezone)
  values (
    btrim(p_name),
    'ws-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12),
    p_country_code,
    p_locale,
    p_currency,
    p_timezone
  )
  returning id into v_workspace_id;

  insert into public.workspace_members (workspace_id, user_id, role) values (v_workspace_id, v_uid, 'workspace_owner');
  insert into public.business_settings (workspace_id, description) values (v_workspace_id, nullif(btrim(p_description), ''));
  insert into public.onboarding_progress (workspace_id, completed_steps, current_step)
  values (v_workspace_id, array['personal_info', 'business_info']::public.onboarding_step[], 'regional_settings');

  insert into public.audit_logs (workspace_id, actor_type, actor_id, action, target_type, target_id, metadata)
  values (v_workspace_id, 'user', v_uid, 'workspace.created', 'workspace', v_workspace_id,
          jsonb_build_object('country_code', p_country_code, 'currency', p_currency));
  return v_workspace_id;
end;
$$;
comment on function public.create_workspace(text, text, text, text, text, text) is
  'Creates a workspace owned by the caller with default business settings and onboarding progress.';
revoke all on function public.create_workspace(text, text, text, text, text, text) from public, anon;
grant execute on function public.create_workspace(text, text, text, text, text, text) to authenticated;
