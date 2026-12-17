begin;

alter table public.branch_officers add column if not exists branch_rank text not null default 'member'
  check (branch_rank in ('secretary', 'deputy', 'member'));
update public.branch_officers set branch_class = btrim(branch_class) where branch_class <> btrim(branch_class);
create unique index if not exists branch_one_secretary
  on public.branch_officers (btrim(branch_class)) where branch_rank = 'secretary';

alter table public.drl_semesters add column if not exists closed_at timestamptz;
alter table public.drl_submissions add column if not exists branch_score numeric,
  add column if not exists branch_scores_detail jsonb,
  add column if not exists submission_revision bigint not null default 0;

-- Chuyển điểm BCH đã lưu theo định dạng cũ sang cột chấm của chi đoàn.
update public.drl_submissions
set branch_score = coalesce(branch_score, final_score),
    branch_scores_detail = coalesce(branch_scores_detail, scores_detail::jsonb - 'extraPoints'),
    final_score = null,
    status = 'Đã nộp'
where lower(btrim(status)) in ('chờ duyệt đoàn khoa', 'cho duyet doan khoa');

create table if not exists public.staff_settings (key text primary key, value text not null);
alter table public.staff_settings enable row level security;
revoke all on public.staff_settings from anon, authenticated;
grant select, insert, update on public.staff_settings to service_role;
insert into public.staff_settings (key, value)
  select key, value from public.site_settings where key = 'admin_custom_password' and value is not null
  on conflict (key) do nothing;
delete from public.site_settings where key = 'admin_custom_password';

create table if not exists public.drl_branch_reviews (
  semester_id text not null,
  branch_class text not null,
  sent_at timestamptz not null default now(),
  sent_by text not null,
  approved_at timestamptz,
  scores jsonb not null,
  primary key (semester_id, branch_class)
);
alter table public.drl_branch_reviews add column if not exists approved_mssvs text[] not null default '{}';
alter table public.drl_branch_reviews add column if not exists needs_reapproval_mssvs text[] not null default '{}';
alter table public.drl_branch_reviews enable row level security;
revoke all on public.drl_branch_reviews from anon, authenticated;
grant select, insert, update on public.drl_branch_reviews to service_role;
revoke all on public.branch_officers from anon, authenticated;
grant select, insert, update, delete on public.branch_officers to service_role;
create unique index if not exists branch_officer_username_unique on public.branch_officers (lower(username));
revoke insert, update, delete on public.drl_semesters, public.students from anon, authenticated;
grant select, insert, update, delete on public.students to service_role;
grant select, insert, update on public.drl_semesters to service_role;

create or replace function public.drl_portal_deadline(value text)
returns timestamptz language sql stable set search_path = public as $$
  select case when value ~ '^\d{4}-\d{2}-\d{2}$'
    then ((value::date + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh')
    else value::timestamptz end
$$;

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
drop trigger if exists guard_drl_student_write on public.drl_submissions;
create trigger guard_drl_student_write before insert or update or delete on public.drl_submissions
for each row execute function public.guard_drl_student_write();

create or replace function public.drl_branch_transition(
  p_semester text, p_class text, p_actor text, p_action text,
  p_mssv text default null, p_score numeric default null, p_details jsonb default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  semester public.drl_semesters%rowtype;
  open_time timestamptz;
  close_time timestamptz;
  review public.drl_branch_reviews%rowtype;
  snapshot jsonb;
  newly_approved text[];
  approved_members text[];
  updated_count integer;
  current_revision bigint;
begin
  select * into semester from public.drl_semesters where id = p_semester for update;
  if not found then raise exception 'Không tìm thấy học kỳ.'; end if;
  open_time := case when semester.start_date::text ~ '^\d{4}-\d{2}-\d{2}$'
    then semester.start_date::date::timestamp at time zone 'Asia/Ho_Chi_Minh'
    else semester.start_date::timestamptz end;
  close_time := least(public.drl_portal_deadline(semester.end_date::text), semester.closed_at);
  select * into review from public.drl_branch_reviews where semester_id = p_semester and branch_class = p_class;

  if p_action in ('send', 'grade') then
    perform 1 from public.branch_officers where username = p_actor and btrim(branch_class) = p_class
      and (p_action = 'grade' or branch_rank = 'secretary') for share;
    if not found then raise exception 'Bạn không có quyền thao tác bảng điểm chi đoàn này.'; end if;
  end if;

  if p_action = 'grade' then
    if review.sent_at is not null then raise exception 'Chi đoàn đã gửi bảng điểm lên BTV Đoàn khoa.'; end if;
    if now() < open_time or now() >= close_time + interval '48 hours' then
      raise exception 'Đã ngoài thời gian chi đoàn chấm điểm.';
    end if;
    select d.submission_revision into current_revision
    from public.drl_submissions d join public.students s on d.mssv = s.mssv
    where s.mssv = p_mssv and btrim(s.student_class) = p_class and d.semester_id = p_semester
      and d.status = 'Đã nộp' and d.final_score is null
      and not public.drl_branch_portal_locked(p_semester, d.student_class)
    for update of d for share of s;
    if not found then raise exception 'Đoàn viên chưa nộp phiếu, không thuộc chi đoàn hoặc phiếu đã gửi BTV.'; end if;
    if p_details->'_submission_revision' is distinct from to_jsonb(current_revision) then
      raise exception 'Phiếu đã thay đổi. Hãy mở lại phiếu để chấm phiên bản mới nhất.';
    end if;
    update public.drl_submissions set branch_score = p_score,
      branch_scores_detail = p_details - '_submission_revision', student_class = p_class
    where mssv = p_mssv and semester_id = p_semester;
  elsif p_action = 'send' then
    if review.sent_at is not null then return; end if;
    if now() < open_time then raise exception 'Học kỳ chưa bắt đầu.'; end if;
    lock table public.students in share mode;
    if exists (
      select 1 from public.students s join public.drl_submissions d on d.mssv = s.mssv
      where btrim(s.student_class) = p_class and d.semester_id = p_semester
        and d.status = 'Đã nộp' and d.final_score is null
        and (d.branch_score is null or btrim(d.student_class) is distinct from p_class)
    ) then
      raise exception 'Còn phiếu đã nộp chưa được chi đoàn chấm. Hãy chấm hết các phiếu đã nộp trước khi gửi.';
    end if;
    select jsonb_agg(jsonb_build_object(
      'mssv', s.mssv, 'name', s.full_name,
      'submitted', coalesce(d.status in ('Đã nộp', 'Đã duyệt') or d.final_score is not null, false),
      'selfScore', case when d.status in ('Đã nộp', 'Đã duyệt') or d.final_score is not null then coalesce(d.self_score, 0) else 0 end,
      'score', case when d.status in ('Đã nộp', 'Đã duyệt') or d.final_score is not null then coalesce(d.final_score, d.branch_score, 0) else 0 end,
      'details', case when d.status in ('Đã nộp', 'Đã duyệt') or d.final_score is not null
        then coalesce(d.branch_scores_detail, d.scores_detail::jsonb - 'extraPoints', p_details, '{}'::jsonb)
        else coalesce(p_details, '{}'::jsonb) end
    ) order by s.mssv) into snapshot
    from public.students s
    left join public.drl_submissions d on d.mssv = s.mssv and d.semester_id = p_semester
    where btrim(s.student_class) = p_class;
    if snapshot is null then raise exception 'Chi đoàn chưa có đoàn viên để gửi bảng điểm.'; end if;
    insert into public.drl_branch_reviews (semester_id, branch_class, sent_by, scores)
      values (p_semester, p_class, p_actor, snapshot);
  elsif p_action in ('approve', 'approve_student') then
    if review.sent_at is null then raise exception 'Bí thư chưa gửi bảng điểm.'; end if;
    if p_action = 'approve_student' and (p_mssv is null or not (
      review.scores @> jsonb_build_array(jsonb_build_object('mssv', p_mssv))
    )) then
      raise exception 'Đoàn viên không có trong bảng điểm đã gửi.';
    end if;
    if review.approved_at is not null then return; end if;

    newly_approved := array(
      select score_row.value->>'mssv' from jsonb_array_elements(review.scores) as score_row(value)
      where (p_action = 'approve' or score_row.value->>'mssv' = p_mssv)
        and not ((score_row.value->>'mssv') = any(review.approved_mssvs))
    );
    if cardinality(newly_approved) = 0 then return; end if;

    insert into public.drl_submissions (
      mssv, semester_id, student_name, student_class, self_score, final_score,
      scores_detail, proofs_detail, branch_score, branch_scores_detail, status, submitted_at
    )
    select score_row.value->>'mssv', p_semester, score_row.value->>'name', p_class,
           coalesce((score_row.value->>'selfScore')::numeric, 0), (score_row.value->>'score')::numeric,
           coalesce(score_row.value->'details', '{}'::jsonb), '{}'::jsonb, (score_row.value->>'score')::numeric,
           coalesce(score_row.value->'details', '{}'::jsonb), 'Đã duyệt',
           case when score_row.value->>'submitted' = 'false' then null else review.sent_at end
    from jsonb_array_elements(review.scores) as score_row(value)
    where (score_row.value->>'mssv') = any(newly_approved)
    on conflict (mssv, semester_id) do update set
      final_score = excluded.final_score,
      self_score = case when drl_submissions.status = 'Đã nộp' or drl_submissions.final_score is not null
        then drl_submissions.self_score else excluded.self_score end,
      scores_detail = case when drl_submissions.status = 'Đã nộp' or drl_submissions.final_score is not null
        then drl_submissions.scores_detail else excluded.scores_detail end,
      branch_score = coalesce(drl_submissions.branch_score, excluded.branch_score),
      branch_scores_detail = coalesce(drl_submissions.branch_scores_detail, excluded.branch_scores_detail),
      status = excluded.status;
    get diagnostics updated_count = row_count;
    if updated_count <> cardinality(newly_approved) then
      raise exception 'Không ghi được toàn bộ điểm đã duyệt.';
    end if;
    approved_members := review.approved_mssvs || newly_approved;
    update public.drl_branch_reviews
      set approved_mssvs = approved_members,
          needs_reapproval_mssvs = array(select member from unnest(coalesce(review.needs_reapproval_mssvs, '{}')) member where not (member = any(newly_approved))),
          approved_at = case when cardinality(approved_members) = jsonb_array_length(review.scores) then now() end
      where semester_id = p_semester and branch_class = p_class;
  else
    raise exception 'Thao tác không hợp lệ.';
  end if;
end
$$;

revoke all on function public.drl_branch_transition(text,text,text,text,text,numeric,jsonb)
  from public, anon, authenticated;
grant execute on function public.drl_branch_transition(text,text,text,text,text,numeric,jsonb) to service_role;



create or replace function public.drl_branch_review_proof(
  p_id text, p_semester text, p_mssv text, p_class text, p_actor text, p_approved boolean
) returns void language plpgsql security definer set search_path = public as $$
declare
  semester public.drl_semesters%rowtype;
  open_time timestamptz;
  close_time timestamptz;
begin
  select * into semester from public.drl_semesters where id = p_semester for update;
  if not found then raise exception 'Không tìm thấy học kỳ.'; end if;
  open_time := case when semester.start_date::text ~ '^\d{4}-\d{2}-\d{2}$'
    then semester.start_date::date::timestamp at time zone 'Asia/Ho_Chi_Minh'
    else semester.start_date::timestamptz end;
  close_time := least(public.drl_portal_deadline(semester.end_date::text), semester.closed_at);
  if public.drl_branch_portal_locked(p_semester, p_class) then
    raise exception 'Chi đoàn đã gửi bảng điểm lên BTV Đoàn khoa.';
  end if;
  if now() < open_time or now() >= close_time + interval '48 hours' then
    raise exception 'Đã ngoài thời gian duyệt minh chứng của chi đoàn.';
  end if;
  perform 1 from public.branch_officers where username = p_actor and btrim(branch_class) = p_class for share;
  if not found then raise exception 'Bạn không có quyền duyệt minh chứng của chi đoàn này.'; end if;
  perform 1 from public.students where mssv = p_mssv and btrim(student_class) = p_class for share;
  if not found then raise exception 'Đoàn viên không thuộc chi đoàn.'; end if;
  if p_approved is null then
    delete from public.proofs where id::text = p_id and mssv = p_mssv and semester_id = p_semester;
  else
    update public.proofs set status = case when p_approved then 'Đã duyệt' else 'Chờ duyệt' end
      where id::text = p_id and mssv = p_mssv and semester_id = p_semester;
  end if;
  if not found then raise exception 'Không tìm thấy minh chứng thuộc chi đoàn.'; end if;
end
$$;

create or replace function public.rename_drl_branch(p_old text, p_new text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform 1 from public.drl_semesters order by id for update;
  if exists (select 1 from public.students where btrim(student_class) = p_new)
    or exists (select 1 from public.branch_officers where btrim(branch_class) = p_new)
    or exists (select 1 from public.drl_branch_reviews where branch_class = p_new) then
    raise exception 'Tên chi đoàn đã tồn tại.';
  end if;
  update public.site_settings set key = 'class:' || lower(p_new), value = p_new, updated_at = now()
    where key = 'class:' || lower(p_old);
  update public.students set student_class = p_new where btrim(student_class) = p_old;
  update public.branch_officers set branch_class = p_new where btrim(branch_class) = p_old;
  update public.drl_submissions set student_class = p_new where btrim(student_class) = p_old;
  update public.drl_branch_reviews set branch_class = p_new where branch_class = p_old;
  update public.events set category = 'Điểm danh Chi đoàn:' || p_new
    where category = 'Điểm danh Chi đoàn:' || p_old;
end
$$;

revoke all on function public.drl_branch_review_proof(text,text,text,text,text,boolean) from public, anon, authenticated;
grant execute on function public.drl_branch_review_proof(text,text,text,text,text,boolean) to service_role;
revoke all on function public.rename_drl_branch(text,text) from public, anon, authenticated;
grant execute on function public.rename_drl_branch(text,text) to service_role;


create or replace function public.guard_branch_directory_write()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_setting('role', true) in ('anon', 'authenticated') then
    if (tg_op <> 'INSERT' and left(old.key, 6) = 'class:')
      or (tg_op <> 'DELETE' and left(new.key, 6) = 'class:') then
      raise exception 'Chỉ quản trị viên cao nhất được thay đổi danh sách chi đoàn.';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$$;

drop trigger if exists guard_branch_directory_write on public.site_settings;
create trigger guard_branch_directory_write before insert or update or delete on public.site_settings
for each row execute function public.guard_branch_directory_write();
grant select, insert on public.site_settings to service_role;

create or replace function public.delete_drl_branch(p_class text, p_delete_officers boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(btrim(p_class), '') in ('', '__BAN_BIEN_TAP__', '__BTV_DOAN_KHOA__', '__DOAN_KHOA_BI_THU__', '__DOAN_KHOA_BCH__') then
    raise exception 'Tên chi đoàn không hợp lệ.';
  end if;

  perform 1 from public.site_settings
    where left(key, 6) = 'class:' and value = p_class for update;

  lock table public.students in share mode;
  lock table public.branch_officers in share row exclusive mode;
  lock table public.drl_submissions, public.drl_branch_reviews, public.events in share mode;

  if exists (select 1 from public.students where btrim(student_class) = p_class) then
    raise exception 'Chi đoàn còn đoàn viên. Hãy chuyển đoàn viên sang chi đoàn khác trước khi xóa.';
  end if;
  if exists (select 1 from public.drl_submissions where btrim(student_class) = p_class)
    or exists (select 1 from public.drl_branch_reviews where branch_class = p_class)
    or exists (select 1 from public.events where category = 'Điểm danh Chi đoàn:' || p_class) then
    raise exception 'Chi đoàn có lịch sử điểm rèn luyện hoặc điểm danh.';
  end if;

  if p_delete_officers is true then
    delete from public.branch_officers where btrim(branch_class) = p_class;
  elsif exists (select 1 from public.branch_officers where btrim(branch_class) = p_class) then
    raise exception using errcode = 'P1001',
      message = 'Chi đoàn còn tài khoản cán bộ. Xác nhận để xóa các tài khoản cùng chi đoàn.';
  end if;

  delete from public.site_settings where left(key, 6) = 'class:' and value = p_class;
end
$$;

create or replace function public.delete_drl_branch(p_class text)
returns void language sql set search_path = public as $$
  select public.delete_drl_branch(p_class, false);
$$;

revoke all on function public.delete_drl_branch(text, boolean) from public, anon, authenticated;
grant execute on function public.delete_drl_branch(text, boolean) to service_role;
revoke all on function public.delete_drl_branch(text) from public, anon, authenticated;
grant execute on function public.delete_drl_branch(text) to service_role;

create or replace function public.delete_drl_branch_member(p_mssv text)
returns void language plpgsql security definer set search_path = public as $$
begin
  lock table public.students in share row exclusive mode;
  perform 1 from public.students where mssv = p_mssv for update;
  if not found then raise exception 'Không tìm thấy đoàn viên.'; end if;
  if exists (select 1 from public.drl_submissions where mssv = p_mssv)
    or exists (select 1 from public.proofs where mssv = p_mssv)
    or exists (select 1 from public.drl_branch_reviews where scores @> jsonb_build_array(jsonb_build_object('mssv', p_mssv))) then
    raise exception 'Đoàn viên có minh chứng hoặc dữ liệu điểm. Hồ sơ được giữ lại để tra cứu.';
  end if;
  delete from public.students where mssv = p_mssv;
end
$$;

revoke all on function public.delete_drl_branch_member(text) from public, anon, authenticated;
grant execute on function public.delete_drl_branch_member(text) to service_role;

create or replace function public.replace_branch_members(p_class text, p_members jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if jsonb_array_length(p_members) = 0 then raise exception 'Danh sách đoàn viên trống.'; end if;
  lock table public.students in share row exclusive mode;
  if exists (
    select 1 from jsonb_populate_recordset(null::public.students, p_members) m
    join public.students s on s.mssv = m.mssv
    where btrim(s.student_class) is distinct from p_class
  ) then raise exception 'File có mã sinh viên đang thuộc chi đoàn khác.'; end if;

  insert into public.students (
    mssv, full_name, email, student_class, password, birth_date, birth_place, union_date,
    party_date, so_doan, chua_ket_nap_doan
  )
  select mssv, full_name, email, p_class, password, birth_date, birth_place, union_date,
    party_date, so_doan, chua_ket_nap_doan
  from jsonb_populate_recordset(null::public.students, p_members)
  on conflict (mssv) do update set full_name = excluded.full_name, email = excluded.email,
    birth_date = coalesce(excluded.birth_date, students.birth_date), birth_place = excluded.birth_place,
    union_date = excluded.union_date, party_date = excluded.party_date, so_doan = excluded.so_doan,
    chua_ket_nap_doan = excluded.chua_ket_nap_doan;

  delete from public.students s where btrim(s.student_class) = p_class
    and not exists (select 1 from jsonb_array_elements(p_members) m where (m->>'mssv') = s.mssv);
end
$$;

revoke all on function public.replace_branch_members(text,jsonb) from public, anon, authenticated;
grant execute on function public.replace_branch_members(text,jsonb) to service_role;

commit;
