-- Apply to an existing branch workflow. No grade, roster or submission data is rewritten.
begin;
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
    -- A valid student resubmission clears review fields atomically. This
    -- allows a reopened branch portal without accepting a grade-only edit.
    if student_changed then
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
commit;
