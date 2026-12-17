-- Combined additive DRL workflow migration.
-- Run this single file in Supabase SQL Editor. It preserves existing data.
-- Order: sent-review protection, submission gates, feedback, resend workflow.

begin;

-- Members whose scores changed after a previously approved resend. Existing
-- review rows are preserved; this column only adds re-approval metadata.
alter table public.drl_branch_reviews
  add column if not exists needs_reapproval_mssvs text[] not null default '{}';

-- ===== supabase/drl_protect_sent_reviews.sql =====
-- Apply to an existing branch workflow. No grade, roster or submission data is rewritten.

create or replace function public.drl_branch_portal_locked(p_semester text, p_class text)
returns boolean language sql volatile security definer set search_path = public as $$
  select exists (
    select 1 from public.drl_branch_reviews
    where semester_id = p_semester and branch_class = btrim(p_class)
  );
$$;

revoke all on function public.drl_branch_portal_locked(text,text) from public;
grant execute on function public.drl_branch_portal_locked(text,text) to anon, authenticated, service_role;

create or replace function public.drl_member_in_sent_review(p_semester text, p_mssv text)
returns boolean language sql volatile set search_path = public as $$
  select exists (
    select 1 from public.drl_branch_reviews
    where semester_id = p_semester and scores @> jsonb_build_array(jsonb_build_object('mssv', p_mssv))
  );
$$;
revoke all on function public.drl_member_in_sent_review(text,text) from public, anon, authenticated;

create or replace function public.guard_drl_student_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  semester public.drl_semesters%rowtype;
  member public.students%rowtype;
  student_changed boolean;
begin
  if current_setting('role', true) not in ('anon', 'authenticated') then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_op = 'DELETE' then raise exception 'Không thể xóa phiếu ĐRL.'; end if;
  select * into semester from public.drl_semesters where id = new.semester_id for share;
  if not found or not semester.is_active or semester.closed_at is not null
    or now() < (case when semester.start_date::text ~ '^\d{4}-\d{2}-\d{2}$'
      then semester.start_date::date::timestamp at time zone 'Asia/Ho_Chi_Minh'
      else semester.start_date::timestamptz end)
    or now() >= public.drl_portal_deadline(semester.end_date::text) then
    raise exception 'Cổng nộp điểm rèn luyện đã khóa.';
  end if;
  select mssv, full_name, student_class into member.mssv, member.full_name, member.student_class
    from public.students where mssv = new.mssv for share;
  if not found then raise exception 'Không tìm thấy đoàn viên.'; end if;

  -- The semester lock serializes this check with the secretary's send transaction.
  if public.drl_branch_portal_locked(new.semester_id, member.student_class)
    or public.drl_member_in_sent_review(new.semester_id, new.mssv) then
    raise exception 'Chi đoàn đã gửi bảng điểm lên BTV Đoàn khoa. Cổng nộp phiếu đã khóa.';
  end if;

  if tg_op = 'INSERT' then
    if new.status is distinct from 'Đã nộp' or new.final_score is not null
      or new.branch_score is not null or new.branch_scores_detail is not null
      or new.submission_revision is distinct from 0 then
      raise exception 'Phiếu nộp không được chứa điểm duyệt.';
    end if;
  else
    if public.drl_branch_portal_locked(old.semester_id, old.student_class) then
      raise exception 'Chi đoàn đã gửi bảng điểm lên BTV Đoàn khoa. Cổng nộp phiếu đã khóa.';
    end if;
    if old.mssv is distinct from new.mssv or old.semester_id is distinct from new.semester_id then
      raise exception 'Không thể sửa định danh phiếu ĐRL.';
    end if;
    student_changed := new.self_score is distinct from old.self_score
      or new.scores_detail::jsonb is distinct from old.scores_detail::jsonb
      or new.proofs_detail::jsonb is distinct from old.proofs_detail::jsonb
      or new.submitted_at is distinct from old.submitted_at
      or new.status is distinct from old.status
      or btrim(old.student_class) is distinct from btrim(member.student_class)
      or old.final_score is not null
      or old.status = 'Đã duyệt';
    if not student_changed and ((new.final_score is not null and new.final_score is distinct from old.final_score)
      or (new.status is distinct from 'Đã nộp' and new.status is distinct from old.status)) then
      raise exception 'Phiếu nộp không được chứa điểm duyệt.';
    end if;
    if not student_changed and (new.branch_score is distinct from old.branch_score
      or new.branch_scores_detail is distinct from old.branch_scores_detail
      or new.submission_revision is distinct from old.submission_revision) then
      raise exception 'Phiếu nộp không được sửa điểm chi đoàn chấm.';
    end if;
    -- Only a resubmission before the roster is sent may reset its own grade.
    if new.self_score is distinct from old.self_score
      or new.scores_detail::jsonb is distinct from old.scores_detail::jsonb
      or new.proofs_detail::jsonb is distinct from old.proofs_detail::jsonb
      or new.submitted_at is distinct from old.submitted_at
      or new.status is distinct from old.status
      or btrim(old.student_class) is distinct from btrim(member.student_class)
      or old.final_score is not null
      or old.status = 'Đã duyệt' then
      new.status := 'Đã nộp';
      new.final_score := null;
      new.branch_score := null;
      new.branch_scores_detail := null;
      new.submission_revision := old.submission_revision + 1;
    end if;
  end if;
  new.student_class := btrim(member.student_class);
  new.student_name := member.full_name;
  return new;
end
$$;
create or replace trigger guard_drl_student_write before insert or update or delete on public.drl_submissions
for each row execute function public.guard_drl_student_write();

-- Proofs had no guard: students could still add/edit proofs after the branch sent its sheet.
create or replace function public.guard_drl_proof_write()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  semester public.drl_semesters%rowtype;
  member_class text;
  target_semester text;
  target_mssv text;
begin
  if current_setting('role', true) not in ('anon', 'authenticated') then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    target_semester := old.semester_id;
    target_mssv := old.mssv;
  else
    target_semester := new.semester_id;
    target_mssv := new.mssv;
  end if;
  -- Attendance proofs carry no semester and are not part of the DRL submission window.
  if target_semester is null then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  -- Officers/BTV toggle only the review status, including after the branch has sent its sheet.
  if tg_op = 'UPDATE'
    and new.mssv is not distinct from old.mssv
    and new.semester_id is not distinct from old.semester_id
    and new.title is not distinct from old.title
    and new.category_code is not distinct from old.category_code
    and new.points is not distinct from old.points
    and new.image is not distinct from old.image
    and new.source is not distinct from old.source then
    return new;
  end if;
  select * into semester from public.drl_semesters where id = target_semester for share;
  if not found or not semester.is_active or semester.closed_at is not null
    or now() < (case when semester.start_date::text ~ '^\d{4}-\d{2}-\d{2}$'
      then semester.start_date::date::timestamp at time zone 'Asia/Ho_Chi_Minh'
      else semester.start_date::timestamptz end)
    or now() >= public.drl_portal_deadline(semester.end_date::text) then
    raise exception 'Cổng nộp điểm rèn luyện đã khóa.';
  end if;
  select student_class into member_class from public.students where mssv = target_mssv for share;
  if not found then raise exception 'Không tìm thấy đoàn viên.'; end if;
  -- The semester lock serializes this check with the secretary's send transaction.
  if public.drl_branch_portal_locked(target_semester, member_class)
    or public.drl_member_in_sent_review(target_semester, target_mssv) then
    raise exception 'Chi đoàn đã gửi bảng điểm lên BTV Đoàn khoa. Cổng nộp phiếu đã khóa.';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$$;
drop trigger if exists guard_drl_proof_write on public.proofs;
create trigger guard_drl_proof_write before insert or update or delete on public.proofs
for each row execute function public.guard_drl_proof_write();

-- ===== supabase/drl_submission_locks.sql =====
-- Install after drl_protect_sent_reviews.sql.
-- Per-class locks: branch officers lock student submissions for their class;
-- BTV/admin can also lock student submissions and the branch grading/sending actions.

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

-- ===== supabase/drl_review_feedback.sql =====
-- Install after drl_grade_sync.sql and drl_faculty_scores.sql.
-- Only new objects. Installation does not update any existing submission or review.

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

-- ===== supabase/drl_resend_review.sql =====
-- Additive migration. It keeps the existing sent review and replaces its
-- snapshot when BTV has left the branch resubmission gate open.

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

-- Apply all definitions atomically.
commit;

