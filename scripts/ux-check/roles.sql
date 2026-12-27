-- 로컬 전용. 운영에는 Supabase가 만들어 둔 이 함수가 있고, 20261219001233 마이그레이션이
-- 그 실행 권한을 회수한다. 로컬 DB에는 없어서 마이그레이션이 멈추므로 빈 함수를 먼저 둔다.
create or replace function public.rls_auto_enable() returns event_trigger
  language plpgsql as $$ begin end $$;
