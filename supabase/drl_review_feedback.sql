-- Install after drl_grade_sync.sql and drl_faculty_scores.sql.
-- Only new objects. Installation does not update any existing submission or review.
begin;
alter table public.drl_branch_reviews
  add column if not exists needs_reapproval_mssvs text[] not null default '{}';
create table if not exists public.drl_review_feedback (
  semester_id text not null,
  mssv text not null,
  stage text not null check (stage in ('branch','faculty')),
  submitted_at timestamptz,
  notes jsonb not null default '{}',
  overrides jsonb not null default '{}',
  rejected text[] not null default '{}',
  faculty_total numeric,
  version integer not null default 1,
  edited_by text not null,
  edited_at timestamptz not null default now(),
  primary key (semester_id, mssv, stage)
);
alter table public.drl_review_feedback enable row level security;
revoke all on public.drl_review_feedback from public, anon, authenticated;
grant select on public.drl_review_feedback to service_role;

-- The existing grade checks and the feedback write commit together.
create or replace function public.drl_save_review_feedback(
  p_semester text, p_class text, p_actor text, p_mssv text,
  p_stage text, p_version integer, p_notes jsonb, p_grade jsonb
) returns integer language plpgsql security definer set search_path = public as $$
declare
  submitted timestamptz;
  previous public.drl_review_feedback%rowtype;
  review public.drl_branch_reviews%rowtype;
  next_version integer;
begin
  perform 1 from public.drl_semesters where id = p_semester for update;
  select submitted_at into submitted from public.drl_submissions
    where semester_id = p_semester and mssv = p_mssv;
  select * into previous from public.drl_review_feedback
    where semester_id = p_semester and mssv = p_mssv and stage = p_stage for update;
  if p_version is distinct from (case when previous.submitted_at is not distinct from submitted
    then coalesce(previous.version,0) else 0 end) then
    raise exception 'Ghi chú đã thay đổi. Hãy mở lại phiếu trước khi lưu.';
  end if;
  if p_stage = 'branch' then
    if not coalesce((p_grade->>'notesOnly')::boolean, false) then
      perform public.drl_save_checked_grade(p_semester,p_class,p_actor,p_mssv,
        (p_grade->>'total')::numeric,p_grade->'details',p_grade->'expected');
    end if;
  elsif p_stage = 'faculty' then
    select * into review from public.drl_branch_reviews
      where semester_id = p_semester and branch_class = p_class for update;
    if review.sent_at is null or review.approved_at is not null or p_mssv = any(review.approved_mssvs)
      or not exists (select 1 from jsonb_array_elements(review.scores) s
        where s->>'mssv' = p_mssv and s = p_grade->'expected') then
      raise exception 'Bảng điểm đã thay đổi hoặc đã duyệt. Hãy mở lại phiếu.';
    end if;
    if (p_grade->>'editScores')::boolean then
      perform public.drl_edit_faculty_scores(p_semester,p_class,p_mssv,p_actor,
        (p_grade->>'revision')::bigint,p_grade->'expected',p_grade->'self',
        (p_grade->>'selfTotal')::numeric,p_grade->'details',(p_grade->>'total')::numeric);
    end if;
  else
    raise exception 'Cấp chấm không hợp lệ.';
  end if;
  insert into public.drl_review_feedback as f
    (semester_id,mssv,stage,submitted_at,notes,overrides,rejected,faculty_total,edited_by)
    values (p_semester,p_mssv,p_stage,submitted,p_notes,coalesce(p_grade->'overrides','{}'::jsonb),
      array(select jsonb_array_elements_text(coalesce(p_grade->'rejected','[]'::jsonb))), (p_grade->>'facultyTotal')::numeric,p_actor)
    on conflict (semester_id,mssv,stage) do update set
      submitted_at=excluded.submitted_at, notes=excluded.notes, overrides=excluded.overrides,
      rejected=excluded.rejected, faculty_total=excluded.faculty_total,
      edited_by=p_actor, edited_at=now(), version=f.version+1 returning f.version into next_version;
  return next_version;
end;
$$;
revoke all on function public.drl_save_review_feedback(text,text,text,text,text,integer,jsonb,jsonb)
  from public, anon, authenticated;
grant execute on function public.drl_save_review_feedback(text,text,text,text,text,integer,jsonb,jsonb) to service_role;

-- Reuse the existing approval workflow. Only published totals can differ from the class.
create or replace function public.drl_approve_with_feedback(
  p_semester text, p_class text, p_actor text, p_action text, p_mssv text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  review public.drl_branch_reviews%rowtype;
  targets text[];
  totals jsonb;
  affected integer;
begin
  perform 1 from public.drl_semesters where id = p_semester for update;
  select * into review from public.drl_branch_reviews
    where semester_id = p_semester and branch_class = p_class for update;
  if review.sent_at is null or p_action is null or p_action not in ('approve','approve_student','unapprove','unapprove_student')
    or (p_action in ('approve_student','unapprove_student')) <> (p_mssv is not null) then
    raise exception 'Bảng điểm hoặc thao tác không hợp lệ.';
  end if;
  if review.approved_at is not null then
    review.approved_mssvs := array(select value->>'mssv' from jsonb_array_elements(review.scores));
  end if;
  select jsonb_object_agg(s->>'mssv', coalesce(f.faculty_total, (s->>'score')::numeric)) into totals
    from jsonb_array_elements(review.scores) s
    left join public.drl_submissions d on d.semester_id=p_semester and d.mssv=s->>'mssv'
    left join public.drl_review_feedback f on f.semester_id=p_semester and f.mssv=s->>'mssv'
      and f.stage='faculty' and f.submitted_at is not distinct from d.submitted_at::timestamptz;
  if p_action in ('approve','approve_student') then
    perform public.drl_faculty_approval(p_semester,p_class,p_actor,p_action,p_mssv);
    update public.drl_submissions d set final_score = (totals->>d.mssv)::numeric
      where d.semester_id=p_semester and totals ? d.mssv and d.status='Đã duyệt'
        and (p_mssv is null or d.mssv=p_mssv) and not (d.mssv=any(review.approved_mssvs))
        and d.final_score is distinct from (totals->>d.mssv)::numeric;
  else
    if p_action='unapprove' and review.approved_at is null then
      raise exception 'Chi đoàn chưa được duyệt toàn bộ.';
    end if;
    targets := array(select member from unnest(review.approved_mssvs) member
      where p_mssv is null or member=p_mssv);
    if cardinality(targets)=0 then return totals; end if;
    update public.drl_submissions d set final_score=null,
      status=case when s->>'submitted'='false' then 'Chưa nộp' else 'Đã nộp' end,
      submission_revision=d.submission_revision+1
      from jsonb_array_elements(review.scores) s
      where d.semester_id=p_semester and d.mssv=s->>'mssv' and d.mssv=any(targets)
        and d.status='Đã duyệt' and d.final_score=(totals->>d.mssv)::numeric;
    get diagnostics affected = row_count;
    if affected <> cardinality(targets) then
      raise exception 'Điểm công bố đã thay đổi. Hãy kiểm tra lại trước khi hủy duyệt.';
    end if;
    update public.drl_branch_reviews set approved_at=null,
      approved_mssvs=array(select member from unnest(review.approved_mssvs) member where not (member=any(targets))),
      needs_reapproval_mssvs=array(select member from unnest(coalesce(review.needs_reapproval_mssvs, '{}')) member where member=any(targets))
      where semester_id=p_semester and branch_class=p_class;
    insert into public.drl_faculty_score_history
      (semester_id,branch_class,mssv,edited_by,previous_scores,updated_scores)
      select p_semester,p_class,s->>'mssv',p_actor,
        s || jsonb_build_object('approved',true,'finalScore',totals->(s->>'mssv')),
        s || jsonb_build_object('approved',false)
      from jsonb_array_elements(review.scores) s where s->>'mssv'=any(targets);
  end if;
  return totals;
end;
$$;
revoke all on function public.drl_approve_with_feedback(text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.drl_approve_with_feedback(text,text,text,text,text) to service_role;
commit;
