-- Run after drl_branch_workflow.sql. Installing this function changes no scores.
begin;

create or replace function public.drl_save_checked_grade(
  p_semester text, p_class text, p_actor text, p_mssv text,
  p_score numeric, p_details jsonb, p_expected jsonb
) returns void language plpgsql security definer set search_path = public as $$
declare
  saved public.drl_submissions%rowtype;
begin
  -- Use the same lock order as send/approve. The transition validates role,
  -- membership, revision and deadline before this transaction can commit.
  perform 1 from public.drl_semesters where id = p_semester for update;
  select * into saved from public.drl_submissions
    where semester_id = p_semester and mssv = p_mssv for update;
  if not found or saved.status is distinct from 'Đã nộp'
    or public.drl_member_in_sent_review(p_semester, p_mssv)
    or p_expected is distinct from jsonb_build_object(
      'branch_score', saved.branch_score, 'branch_scores_detail', saved.branch_scores_detail,
      'final_score', saved.final_score, 'submission_revision', saved.submission_revision
    ) then
    raise exception 'Phiếu đã thay đổi hoặc đã gửi BTV. Hãy kiểm tra lại phiên bản mới nhất.';
  end if;
  if saved.final_score is not null then
    update public.drl_submissions set final_score = null
      where semester_id = p_semester and mssv = p_mssv;
  end if;
  perform public.drl_branch_transition(p_semester, p_class, p_actor, 'grade', p_mssv, p_score, p_details);
end;
$$;

revoke all on function public.drl_save_checked_grade(text,text,text,text,numeric,jsonb,jsonb)
  from public, anon, authenticated;
grant execute on function public.drl_save_checked_grade(text,text,text,text,numeric,jsonb,jsonb) to service_role;
commit;
