-- Apply after drl_branch_workflow.sql. Existing rows are not changed or validated.
begin;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.proofs'::regclass
      and conname = 'proofs_drl_semester_restrict'
  ) then
    alter table public.proofs add constraint proofs_drl_semester_restrict
      foreign key (semester_id) references public.drl_semesters(id) on delete restrict not valid;
  end if;
end;
$$;

create or replace function public.delete_empty_drl_semester(p_semester text)
returns void language plpgsql security definer set search_path = public
as $$
declare
  has_drafts boolean;
begin
  -- Serialize with submission guards, draft saves, review actions and the proof FK.
  perform 1 from public.drl_semesters where id = p_semester for update;
  if not found then raise exception 'Không tìm thấy học kỳ cần xóa.'; end if;

  if exists (select 1 from public.drl_submissions where semester_id = p_semester)
    or exists (select 1 from public.proofs where semester_id = p_semester)
    or exists (select 1 from public.drl_branch_reviews where semester_id = p_semester) then
    raise exception 'Học kỳ đã có phiếu, minh chứng hoặc bảng điểm. Hãy giữ lại để tra cứu.';
  end if;

  if to_regclass('public.drl_draft_versions') is not null then
    execute 'select exists (select 1 from public.drl_draft_versions where semester_id = $1)'
      into has_drafts using p_semester;
    if has_drafts then
      raise exception 'Học kỳ đã có bản nháp của sinh viên. Hãy giữ lại để tránh mất dữ liệu.';
    end if;
  end if;

  delete from public.drl_semesters where id = p_semester;
end;
$$;
revoke all on function public.delete_empty_drl_semester(text) from public, anon, authenticated;
grant execute on function public.delete_empty_drl_semester(text) to service_role;

commit;
