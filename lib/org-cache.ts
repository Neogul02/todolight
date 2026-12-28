import type { QueryClient } from '@tanstack/react-query';
import type { OrgWithRole } from '@/app/(app)/OrgContext';

/**
 * 조직 이름·아이콘을 바꾼 직후, 화면에 이미 떠 있는 조직 목록(`['my-orgs']`)을 그 자리에서 고친다.
 *
 * 상단 바·조직 전환 시트·팀 화면이 전부 이 캐시를 본다. `router.refresh()`는 서버 프롭만 바꾸고
 * 그 프롭은 initialData라 캐시에 안 들어간다 — 저장은 됐는데 화면에는 옛 사진이 남아서
 * "저장 버튼을 눌러야 하나"로 보였다. 내 사진·이름의 `patchMyIdentity`와 같은 이유다.
 */
export async function patchOrg(
  queryClient: QueryClient,
  orgId: string,
  patch: { name?: string; image_url?: string | null }
) {
  // 날아다니던 조회가 늦게 도착해 방금 바꾼 값을 옛 값으로 덮지 않게 먼저 멈춘다
  await queryClient.cancelQueries({ queryKey: ['my-orgs'] });
  queryClient.setQueryData<OrgWithRole[]>(['my-orgs'], old =>
    old?.map(o => (o.id === orgId ? { ...o, ...patch } : o))
  );
}
