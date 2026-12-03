-- Chạy một lần trong Supabase SQL Editor để trang cán bộ nhận điểm danh qua WebSocket.
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'proofs'
  ) then
    alter publication supabase_realtime add table public.proofs;
  end if;
end
$$;

