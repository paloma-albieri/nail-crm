-- Resumable onboarding state (Phase 2, P2-04). See docs/MVP_SCOPE.md #3 and docs/PRD.md FR-ONB.

create type public.onboarding_step as enum (
  'personal_info', 'business_info', 'regional_settings', 'services', 'working_hours', 'appointment_rules',
  'ai_assistant', 'channels', 'automations', 'subscription', 'test_conversation', 'activation'
);
comment on type public.onboarding_step is 'The 12 onboarding steps, in order. Steps 1-3 and 12 cannot be skipped.';

create table public.onboarding_progress (
  workspace_id    uuid primary key references public.workspaces (id) on delete cascade,
  current_step    public.onboarding_step not null default 'regional_settings',
  completed_steps public.onboarding_step[] not null default '{}',
  skipped_steps   public.onboarding_step[] not null default '{}',
  step_data       jsonb not null default '{}'::jsonb check (jsonb_typeof(step_data) = 'object'),
  completed_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
comment on table public.onboarding_progress is
  'Which onboarding steps are completed or skipped. Written only by complete_onboarding_step() and create_workspace().';

create trigger onboarding_progress_set_updated_at before update on public.onboarding_progress
  for each row execute function public.set_updated_at();

alter table public.onboarding_progress enable row level security;
alter table public.onboarding_progress force row level security;

create policy onboarding_progress_select_member on public.onboarding_progress for select to authenticated
  using ((select public.is_workspace_member(workspace_id)));

revoke all on public.onboarding_progress from anon, authenticated;
grant select on public.onboarding_progress to authenticated;

-- First step (in enum order) that is neither completed nor skipped.
create or replace function public.next_onboarding_step(
  p_completed public.onboarding_step[], p_skipped public.onboarding_step[]
) returns public.onboarding_step
language sql
immutable
set search_path = ''
as $$
  select s
    from unnest(enum_range(null::public.onboarding_step)) as s
   where not (s = any (p_completed || p_skipped))
   order by s
   limit 1;
$$;

-- ---------------------------------------------------------------------------
-- complete_onboarding_step: marks a step completed (or skipped) after validating its preconditions.
-- ---------------------------------------------------------------------------
create or replace function public.complete_onboarding_step(
  p_workspace_id uuid, p_step public.onboarding_step, p_skip boolean default false
) returns public.onboarding_progress
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.onboarding_progress;
begin
  if not public.can_write_workspace(p_workspace_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_row from public.onboarding_progress where workspace_id = p_workspace_id for update;
  if not found then
    raise exception 'onboarding not found' using errcode = 'P0002';
  end if;

  if p_skip then
    if p_step in ('personal_info', 'business_info', 'regional_settings', 'activation') then
      raise exception 'step cannot be skipped: %', p_step using errcode = '22023';
    end if;
    if not (p_step = any (v_row.completed_steps)) and not (p_step = any (v_row.skipped_steps)) then
      v_row.skipped_steps := v_row.skipped_steps || p_step;
    end if;
  else
    if p_step = 'working_hours'
       and not exists (select 1 from public.availability_rules where workspace_id = p_workspace_id) then
      raise exception 'working hours required' using errcode = '23514';
    end if;
    if not (p_step = any (v_row.completed_steps)) then
      v_row.completed_steps := v_row.completed_steps || p_step;
    end if;
    v_row.skipped_steps := array_remove(v_row.skipped_steps, p_step);
  end if;

  v_row.current_step := coalesce(public.next_onboarding_step(v_row.completed_steps, v_row.skipped_steps), 'activation');
  if 'activation' = any (v_row.completed_steps) and v_row.completed_at is null then
    v_row.completed_at := now();
  end if;

  update public.onboarding_progress
     set completed_steps = v_row.completed_steps,
         skipped_steps = v_row.skipped_steps,
         current_step = v_row.current_step,
         completed_at = v_row.completed_at
   where workspace_id = p_workspace_id
  returning * into v_row;

  insert into public.audit_logs (workspace_id, actor_type, actor_id, action, target_type, target_id, metadata)
  values (p_workspace_id, 'user', auth.uid(),
          case when p_skip then 'onboarding.step_skipped' else 'onboarding.step_completed' end,
          'workspace', p_workspace_id, jsonb_build_object('step', p_step));
  return v_row;
end;
$$;
revoke all on function public.complete_onboarding_step(uuid, public.onboarding_step, boolean) from public, anon;
grant execute on function public.complete_onboarding_step(uuid, public.onboarding_step, boolean) to authenticated;
