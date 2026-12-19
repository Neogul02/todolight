-- 클라이언트 키(anon·authenticated)로 테이블에 직접 쓰는 길을 닫는다.
--
-- 이 앱의 쓰기는 전부 서버 액션(service_role)을 거친다 — 웹도, iOS(/api/v1)도.
-- 클라이언트가 publishable 키로 쓰는 건 로그인 · Storage 업로드 · 실시간(SELECT)뿐이다.
-- 그런데 테이블 권한과 RLS 쓰기 정책은 남아 있어서, 로그인한 누구나 PostgREST로
-- 서버 액션의 검사(초대 이메일, 좌석·조직 수 제한, canManageTodo, 아바타 URL 검증)를
-- 건너뛸 수 있었다. 가장 나쁜 경로:
--   초대받은 사람이 자기 초대 행의 org_id를 아무 조직으로 바꾼 뒤 수락 → 그 조직에 들어간다.
--   (UPDATE 정책에 WITH CHECK가 없어 USING(이메일 일치)이 새 행에도 그대로 통과한다)
--
-- SELECT는 남긴다 — 실시간 브로드캐스트가 구독자 권한으로 RLS를 판정한다.
-- iOS 1.0은 테이블에 직접 쓰지 않으므로(쓰기는 /api/v1, 사진은 Storage) 깨지지 않는다.

revoke insert, update, delete, truncate, references, trigger
  on all tables in schema public from anon, authenticated;

-- 앞으로 만드는 테이블도 기본으로 쓰기 권한을 주지 않는다
alter default privileges in schema public
  revoke insert, update, delete, truncate, references, trigger on tables from anon, authenticated;

-- 이벤트 트리거용 함수 — 직접 부를 이유가 없다
revoke all on function public.rls_auto_enable() from public, anon, authenticated;

-- Storage: 공개 버킷의 파일 URL(/object/public/...)은 RLS를 보지 않으므로 읽기 정책이 필요 없다.
-- 누구에게나 열린 SELECT 정책은 버킷 **목록 조회**만 열어 준다 — org-images는 경로 첫 폴더가
-- 조직 id라, 목록이 곧 조직 id 목록이었다. 업로드의 upsert가 자기 파일을 읽을 수 있을 만큼만 남긴다.
drop policy if exists avatars_read on storage.objects;
create policy avatars_read on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists org_images_read on storage.objects;
create policy org_images_read on storage.objects
  for select to authenticated
  using (bucket_id = 'org-images' and public.is_org_manager(((storage.foldername(name))[1])::uuid));
