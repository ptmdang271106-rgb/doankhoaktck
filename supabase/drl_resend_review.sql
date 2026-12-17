-- Additive migration. It keeps the existing sent review and replaces its
-- snapshot when BTV has left the branch resubmission gate open.
begin;

alter table public.drl_branch_reviews
  add column if not exists needs_reapproval_mssvs text[] not null default '{}';

create or replace function public.drl_resend_branch_review(
  p_semester text, p_class text, p_actor text
) returns void language plpgsql security definer set search_path = public as $$
declare
  semester public.drl_semesters%rowtype;
  review public.drl_branch_reviews%rowtype;
  snapshot jsonb;
  changed_mssvs text[] := '{}';
  previous_approved text[] := '{}';
  approved_members text[] := '{}';
begin
  select * into semester from public.drl_semesters where id = p_semester for update;
  if not found then raise exception 'Không tìm thấy học kỳ.'; end if;
  if false then -- BTV's officer gate controls resubmission; deadline is not the gate.
    raise exception 'Chỉ được gửi lại bảng điểm sau khi hết hạn nộp phiếu.';
  end if;
  select * into review from public.drl_branch_reviews
    where semester_id = p_semester and branch_class = btrim(p_class) for update;
  if review.sent_at is null then raise exception 'Chi đoàn chưa gửi bảng điểm lần đầu.'; end if;

  -- Reopen the BTV review while retaining the class scores and all history.
  -- Only members whose submitted/class score snapshot changed need approval again.
  previous_approved := coalesce(review.approved_mssvs, '{}');
  if review.approved_at is not null and cardinality(previous_approved) = 0 then
    select coalesce(array_agg(value->>'mssv' order by value->>'mssv'), '{}')
      into previous_approved from jsonb_array_elements(review.scores);
  end if;

  select jsonb_agg(jsonb_build_object(
    'mssv', s.mssv, 'name', s.full_name,
    'submitted', coalesce(d.status in ('Đã nộp', 'Đã duyệt') or d.final_score is not null, false),
    'selfScore', case when d.status in ('Đã nộp', 'Đã duyệt') or d.final_score is not null then coalesce(d.self_score, 0) else 0 end,
    'score', case when d.status in ('Đã nộp', 'Đã duyệt') or d.final_score is not null then coalesce(d.branch_score, 0) else 0 end,
    'details', case when d.status in ('Đã nộp', 'Đã duyệt') or d.final_score is not null
      then coalesce(d.branch_scores_detail, '{}'::jsonb) else '{}'::jsonb end
  ) order by s.mssv) into snapshot
  from public.students s
  left join public.drl_submissions d on d.mssv = s.mssv and d.semester_id = p_semester
  where btrim(s.student_class) = btrim(p_class);
  if snapshot is null then raise exception 'Chi đoàn chưa có đoàn viên.'; end if;

  select coalesce(array_agg(n.value->>'mssv' order by n.value->>'mssv'), '{}')
    into changed_mssvs
    from jsonb_array_elements(snapshot) n(value)
    where not exists (
      select 1 from jsonb_array_elements(review.scores) o(value)
      where o.value->>'mssv' = n.value->>'mssv'
        and o.value->'submitted' is not distinct from n.value->'submitted'
        and o.value->'selfScore' is not distinct from n.value->'selfScore'
        and o.value->'score' is not distinct from n.value->'score'
        and coalesce(o.value->'details', '{}'::jsonb) is not distinct from coalesce(n.value->'details', '{}'::jsonb)
    );

  select coalesce(array_agg(member order by member), '{}') into approved_members
    from unnest(previous_approved) member
    where not (member = any(changed_mssvs))
      and exists (select 1 from jsonb_array_elements(snapshot) n where n.value->>'mssv' = member);

  update public.drl_submissions d set
    final_score = null,
    status = case when s.value->>'submitted' = 'false' then 'Chưa nộp' else 'Đã nộp' end,
    submission_revision = d.submission_revision + 1
  from jsonb_array_elements(snapshot) s(value)
  where d.semester_id = p_semester and d.mssv = s.value->>'mssv'
    and d.mssv = any(changed_mssvs);

  update public.drl_branch_reviews set
    scores = snapshot, sent_at = now(), sent_by = p_actor,
    approved_at = case when cardinality(approved_members) = jsonb_array_length(snapshot) then now() else null end,
    approved_mssvs = approved_members,
    needs_reapproval_mssvs = changed_mssvs
  where semester_id = p_semester and branch_class = btrim(p_class);
end;
$$;

revoke all on function public.drl_resend_branch_review(text,text,text)
  from public, anon, authenticated;
grant execute on function public.drl_resend_branch_review(text,text,text) to service_role;
commit;
