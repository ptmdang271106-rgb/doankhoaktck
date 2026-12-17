-- Install after drl_branch_workflow.sql. No existing grades are modified.
begin;
alter table public.drl_branch_reviews
  add column if not exists needs_reapproval_mssvs text[] not null default '{}';
create table if not exists public.drl_faculty_score_history (
  id bigint generated always as identity primary key,
  semester_id text not null, branch_class text not null, mssv text not null,
  edited_by text not null, edited_at timestamptz not null default now(),
  previous_scores jsonb not null, updated_scores jsonb not null
);
alter table public.drl_faculty_score_history enable row level security;
revoke all on public.drl_faculty_score_history from public, anon, authenticated;

create or replace function public.drl_edit_faculty_scores(
  p_semester text, p_class text, p_mssv text, p_actor text, p_revision bigint,
  p_expected jsonb, p_self jsonb, p_self_total numeric, p_branch jsonb, p_branch_total numeric
) returns void language plpgsql security definer set search_path = public as $$
declare
  review public.drl_branch_reviews%rowtype;
  saved public.drl_submissions%rowtype;
  pos integer;
  updated jsonb;
begin
  perform 1 from public.drl_semesters where id = p_semester for update;
  select * into review from public.drl_branch_reviews
    where semester_id = p_semester and branch_class = p_class for update;
  if review.sent_at is null or review.approved_at is not null or p_mssv = any(review.approved_mssvs) then
    raise exception 'Phiếu chưa gửi hoặc đã được BTV duyệt.';
  end if;
  select ordinality - 1 into pos from jsonb_array_elements(review.scores) with ordinality
    where value->>'mssv' = p_mssv;
  select * into saved from public.drl_submissions
    where semester_id = p_semester and mssv = p_mssv for update;
  if pos is null or review.scores->pos is distinct from p_expected
    or saved.final_score is not null
  then raise exception 'Bảng điểm đã thay đổi. Vui lòng tải lại.';
  end if;
  updated := p_expected || jsonb_build_object('selfScore', p_self_total, 'score', p_branch_total, 'details', p_branch);
  if p_expected->>'submitted' = 'false' then
    if saved.submitted_at is not null or (saved.mssv is not null and saved.status is distinct from 'Chưa nộp')
      or coalesce((p_expected->>'facultyRevision')::bigint, 0) is distinct from p_revision then
      raise exception 'Trạng thái nộp đã thay đổi. Vui lòng tải lại.';
    end if;
    -- Keep the pending grade on the roster. Never fabricate a student submission.
    updated := updated || jsonb_build_object('selfDetails', p_self, 'facultyRevision', p_revision + 1);
  elsif saved.status is distinct from 'Đã nộp'
    or saved.submission_revision is distinct from p_revision
    or saved.self_score is distinct from (p_expected->>'selfScore')::numeric
    or saved.branch_score is distinct from (p_expected->>'score')::numeric
    or coalesce(saved.branch_scores_detail, saved.scores_detail::jsonb - 'extraPoints') is distinct from p_expected->'details'
  then raise exception 'Dữ liệu phiếu đã thay đổi hoặc lệch bảng điểm. Vui lòng mở lại phiếu để kiểm tra.';
  end if;
  insert into public.drl_faculty_score_history
    (semester_id, branch_class, mssv, edited_by, previous_scores, updated_scores)
    values (p_semester, p_class, p_mssv, p_actor,
      p_expected || jsonb_build_object('selfDetails', coalesce(p_expected->'selfDetails', saved.scores_detail::jsonb, '{}'::jsonb)),
      updated || jsonb_build_object('selfDetails', p_self));
  update public.drl_submissions set self_score = p_self_total, scores_detail = p_self,
    branch_score = p_branch_total, branch_scores_detail = p_branch,
    submission_revision = submission_revision + 1
    where semester_id = p_semester and mssv = p_mssv and p_expected->>'submitted' is distinct from 'false';
  update public.drl_branch_reviews set scores = jsonb_set(scores, array[pos::text], updated)
    where semester_id = p_semester and branch_class = p_class;
end;
$$;
revoke all on function public.drl_edit_faculty_scores(text,text,text,text,bigint,jsonb,jsonb,numeric,jsonb,numeric)
  from public, anon, authenticated;
grant execute on function public.drl_edit_faculty_scores(text,text,text,text,bigint,jsonb,jsonb,numeric,jsonb,numeric)
  to service_role;

create or replace function public.drl_faculty_approval(
  p_semester text, p_class text, p_actor text, p_action text, p_mssv text
) returns void language plpgsql security definer set search_path = public as $$
declare
  review public.drl_branch_reviews%rowtype;
  targets text[];
  affected integer;
  undo boolean := p_action in ('unapprove','unapprove_student');
begin
  perform 1 from public.drl_semesters where id = p_semester for update;
  select * into review from public.drl_branch_reviews
    where semester_id = p_semester and branch_class = p_class for update;
  if review.sent_at is null or p_action is null or p_action not in ('approve','approve_student','unapprove','unapprove_student')
    or (p_action in ('approve_student','unapprove_student')) <> (p_mssv is not null) then
    raise exception 'Bảng điểm hoặc thao tác không hợp lệ.';
  end if;
  if p_action = 'unapprove' and review.approved_at is null then
    raise exception 'Chi đoàn chưa được duyệt toàn bộ.';
  end if;
  if review.approved_at is not null then
    review.approved_mssvs := array(select value->>'mssv' from jsonb_array_elements(review.scores));
  end if;
  targets := array(select value->>'mssv' from jsonb_array_elements(review.scores)
    where (p_mssv is null or value->>'mssv' = p_mssv)
      and ((value->>'mssv') = any(review.approved_mssvs)) = undo);
  if cardinality(targets) = 0 then return; end if;

  if undo then
    update public.drl_submissions d set final_score = null,
      status = case when s->>'submitted' = 'false' then 'Chưa nộp' else 'Đã nộp' end,
      submission_revision = d.submission_revision + 1
      from jsonb_array_elements(review.scores) s
      where d.semester_id = p_semester and d.mssv = s->>'mssv' and d.mssv = any(targets)
        and d.status = 'Đã duyệt' and d.final_score = (s->>'score')::numeric;
    get diagnostics affected = row_count;
    if affected <> cardinality(targets) then
      raise exception 'Điểm công bố đã thay đổi. Vui lòng kiểm tra lại trước khi hủy duyệt.';
    end if;
    update public.drl_branch_reviews set approved_at = null,
      approved_mssvs = array(select member from unnest(review.approved_mssvs) member where not (member = any(targets))),
      needs_reapproval_mssvs = array(select member from unnest(coalesce(review.needs_reapproval_mssvs, '{}')) member where member = any(targets))
      where semester_id = p_semester and branch_class = p_class;
  else
    if exists (select 1 from jsonb_array_elements(review.scores) s
      join public.drl_submissions d on d.mssv = s->>'mssv' and d.semester_id = p_semester
      where d.mssv = any(targets) and s->>'submitted' = 'false'
        and (d.submitted_at is not null or d.final_score is not null or d.status is distinct from 'Chưa nộp')) then
      raise exception 'Trạng thái nộp đã thay đổi. Vui lòng tải lại.';
    end if;
    perform public.drl_branch_transition(p_semester, p_class, p_actor, p_action, p_mssv);
    -- The original transition uses branch details for new rows. Keep both columns independent.
    update public.drl_submissions d set scores_detail = coalesce(s->'selfDetails', '{}'::jsonb),
      self_score = (s->>'selfScore')::numeric, branch_score = (s->>'score')::numeric,
      branch_scores_detail = s->'details', submitted_at = null
      from jsonb_array_elements(review.scores) s
      where d.semester_id = p_semester and d.mssv = s->>'mssv' and d.mssv = any(targets)
        and s->>'submitted' = 'false';
  end if;
  insert into public.drl_faculty_score_history
    (semester_id, branch_class, mssv, edited_by, previous_scores, updated_scores)
    select p_semester, p_class, s->>'mssv', p_actor,
      s || jsonb_build_object('approved', undo), s || jsonb_build_object('approved', not undo)
    from jsonb_array_elements(review.scores) s where s->>'mssv' = any(targets);
end;
$$;
revoke all on function public.drl_faculty_approval(text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.drl_faculty_approval(text,text,text,text,text) to service_role;
commit;
