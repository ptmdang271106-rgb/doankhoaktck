-- Apply after drl_branch_workflow.sql. Existing submissions need no backfill.
begin;

create table if not exists public.drl_draft_versions (
  mssv text not null,
  semester_id text not null,
  version bigint not null,
  edit_id uuid,
  item_id text,
  changed_at timestamptz not null default clock_timestamp(),
  submitted_at timestamptz,
  is_final boolean not null default false,
  snapshot jsonb not null,
  primary key (mssv, semester_id, version),
  unique (mssv, semester_id, edit_id)
);

alter table public.drl_draft_versions enable row level security;
revoke all on public.drl_draft_versions from public, anon, authenticated;
grant select, insert, delete on public.drl_draft_versions to service_role;

create or replace function public.save_drl_draft_versions(
  p_mssv text, p_semester text, p_submitted_at timestamptz, p_edits jsonb
) returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  current_semester public.drl_semesters%rowtype;
  member_class text;
  last_submission timestamptz;
  latest public.drl_draft_versions%rowtype;
  edit jsonb;
  snapshot jsonb;
  points jsonb;
  evidence jsonb;
  scores jsonb;
  next_version bigint;
begin
  if jsonb_typeof(p_edits) is distinct from 'array' or jsonb_array_length(p_edits) not between 1 and 30 then
    raise exception 'Danh sách thay đổi không hợp lệ.';
  end if;
  select * into current_semester from public.drl_semesters where id = p_semester for share;
  if not found or not current_semester.is_active or current_semester.closed_at is not null
    or now() < (case when current_semester.start_date::text ~ '^\d{4}-\d{2}-\d{2}$'
      then current_semester.start_date::date::timestamp at time zone 'Asia/Ho_Chi_Minh'
      else current_semester.start_date::timestamptz end)
    or now() >= public.drl_portal_deadline(current_semester.end_date::text) then
    raise exception 'Cổng nộp phiếu đang đóng.';
  end if;
  select student_class into member_class from public.students where mssv = p_mssv for share;
  if not found or public.drl_branch_portal_locked(p_semester, member_class)
    or public.drl_member_in_sent_review(p_semester, p_mssv) then
    raise exception 'Không thể sửa bản nháp của học kỳ này.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array(p_mssv, p_semester)::text, 0));
  select submitted_at into last_submission from public.drl_submissions
    where mssv = p_mssv and semester_id = p_semester;
  if last_submission is distinct from p_submitted_at then return false; end if;

  select * into latest from public.drl_draft_versions as draft
    where draft.mssv = p_mssv and draft.semester_id = p_semester order by version desc limit 1;
  next_version := coalesce(latest.version, 0);
  for edit in select value from jsonb_array_elements(p_edits) loop
    if exists (select 1 from public.drl_draft_versions
      where mssv = p_mssv and semester_id = p_semester and edit_id = (edit->>'id')::uuid) then
      continue;
    end if;

    -- Apply a cell change to the latest snapshot so independent edits on two devices merge.
    snapshot := coalesce(latest.snapshot, edit->'base');
    points := coalesce(snapshot->'extraPoints', '{}'::jsonb)
      || jsonb_build_object(edit->>'itemId', edit->'score');
    evidence := coalesce(edit->'base'->'evidence', '{}'::jsonb);
    select coalesce(jsonb_object_agg(key, to_jsonb(coalesce((points->>key)::numeric, 0) + value::numeric)), '{}'::jsonb)
      into scores from jsonb_each(evidence);
    snapshot := jsonb_build_object('extraPoints', points, 'evidence', evidence,
      'itemProofs', coalesce(snapshot->'itemProofs', '{}'::jsonb) || (edit->'base'->'itemProofs'),
      'scores', scores);

    next_version := next_version + 1;
    insert into public.drl_draft_versions(mssv, semester_id, version, edit_id, item_id, changed_at, submitted_at, snapshot)
    values (p_mssv, p_semester, next_version, (edit->>'id')::uuid, edit->>'itemId', (edit->>'at')::timestamptz, last_submission, snapshot)
    returning * into latest;
  end loop;
  return true;
end;
$$;
revoke all on function public.save_drl_draft_versions(text,text,timestamptz,jsonb) from public, anon, authenticated;
grant execute on function public.save_drl_draft_versions(text,text,timestamptz,jsonb) to service_role;

create or replace function public.finish_drl_draft_history()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  last_version bigint;
  expected_version text;
begin
  if new.status is distinct from 'Đã nộp' or new.submitted_at is null then return new; end if;
  if tg_op = 'UPDATE' and old.submitted_at is not distinct from new.submitted_at then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array(new.mssv::text, new.semester_id::text)::text, 0));
  select coalesce(max(version), 0) into last_version from public.drl_draft_versions
    where mssv = new.mssv and semester_id = new.semester_id;

  expected_version := new.scores_detail::jsonb->>'_draftVersion';
  if expected_version is not null and expected_version is distinct from last_version::text then
    raise exception 'Phiếu nháp vừa thay đổi trên thiết bị khác. Hãy kiểm tra điểm và nộp lại.';
  end if;
  if expected_version is not null then
    new.scores_detail := new.scores_detail::jsonb - '_draftVersion';
  end if;

  delete from public.drl_draft_versions where mssv = new.mssv and semester_id = new.semester_id;
  insert into public.drl_draft_versions(mssv, semester_id, version, submitted_at, is_final, snapshot)
  values (new.mssv, new.semester_id, last_version + 1, new.submitted_at, true,
    jsonb_build_object('scores', new.scores_detail::jsonb - 'extraPoints', 'total', new.self_score,
      'extraPoints', coalesce(new.scores_detail::jsonb->'extraPoints', '{}'::jsonb),
      'itemProofs', coalesce(new.proofs_detail::jsonb, '{}'::jsonb)));
  return new;
end;
$$;
revoke all on function public.finish_drl_draft_history() from public, anon, authenticated;

-- Run after the existing guard validates ownership, status, and the submission window.
drop trigger if exists zz_finish_drl_draft_history on public.drl_submissions;
create trigger zz_finish_drl_draft_history before insert or update on public.drl_submissions
for each row execute function public.finish_drl_draft_history();

commit;
