-- Install after drl_protect_sent_reviews.sql.
-- Per-class locks: branch officers lock student submissions for their class;
-- BTV/admin can also lock student submissions and the branch grading/sending actions.
begin;
create table if not exists public.drl_submission_locks (
  semester_id text not null,
  branch_class text not null,
  student_locked boolean not null default false,
  officer_locked boolean not null default false,
  updated_by text not null default '',
  updated_at timestamptz not null default now(),
  primary key (semester_id, branch_class)
);
alter table public.drl_submission_locks
  add column if not exists student_locked_by_role text not null default '',
  add column if not exists officer_locked_by_role text not null default '';
alter table public.drl_submission_locks enable row level security;
revoke all on public.drl_submission_locks from public, anon, authenticated;
grant select on public.drl_submission_locks to anon, authenticated, service_role;
grant insert, update, delete on public.drl_submission_locks to service_role;
drop policy if exists "drl_submission_locks public read" on public.drl_submission_locks;
create policy "drl_submission_locks public read" on public.drl_submission_locks
  for select to anon, authenticated using (true);

create or replace function public.drl_branch_portal_locked(p_semester text, p_class text)
returns boolean language sql volatile security definer set search_path = public as $$
  select exists (
    select 1 from public.drl_branch_reviews
    where semester_id = p_semester and branch_class = btrim(p_class) and sent_at is not null
      and not exists (
        select 1 from public.drl_submission_locks l
        where l.semester_id = p_semester and l.branch_class = btrim(p_class)
          and l.student_locked = false
      )
  ) or exists (
    select 1 from public.drl_submission_locks
    where semester_id = p_semester and branch_class = btrim(p_class) and student_locked
  );
$$;
revoke all on function public.drl_branch_portal_locked(text,text) from public;
grant execute on function public.drl_branch_portal_locked(text,text) to anon, authenticated, service_role;

-- A branch review row is retained while it is being edited again. Only a
-- currently sent snapshot must block student writes and branch grading.
create or replace function public.drl_member_in_sent_review(p_semester text, p_mssv text)
returns boolean language sql volatile security definer set search_path = public as $$
  select exists (
    select 1
    from public.drl_branch_reviews r
    join public.students s on s.mssv = p_mssv
    where r.semester_id = p_semester and r.sent_at is not null
      and r.scores @> jsonb_build_array(jsonb_build_object('mssv', p_mssv))
      and public.drl_branch_portal_locked(p_semester, s.student_class)
  );
$$;
revoke all on function public.drl_member_in_sent_review(text,text) from public, anon, authenticated;
commit;
