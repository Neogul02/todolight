import { cookies } from 'next/headers';
import { QueryClient, dehydrate, HydrationBoundary } from '@tanstack/react-query';
import { fetchOrgMembers } from '@/app/actions/orgs';
import { fetchOrgTodos } from '@/app/actions/todos';
import { boardKeys } from '@/lib/query-keys';
import BoardPane from '../BoardPane';
import { getAuthUser } from '@/app/actions/_base';
import { BOARD_CACHE_COOKIE } from '@/lib/board-cache';

const ACTIVE_ORG_COOKIE = 'todolight_active_org';

/**
 * 보드 화면(app/(app)/BoardPane.tsx).
 *
 * <BoardPane />만 그리면 멤버·할 일이 전부 클라이언트 useQuery라서 "서버가 조직·프로필 내려줌 →
 * 하이드레이션 → 그제서야 왕복 한 번 더"의 2단 폭포가 생긴다.
 * 여기서 마지막으로 보던 조직(쿠키, hooks/useActiveOrg.ts가 채워 둔다)의 멤버·할 일을
 * 서버에서 미리 읽어 하이드레이션해 둔다 — 클라이언트 훅은 그대로 두고 쿼리 키만 맞추면
 * TanStack Query가 이 캐시를 그대로 쓴다.
 */
export default async function BoardPage() {
  const cookieStore = await cookies();
  const orgId = cookieStore.get(ACTIVE_ORG_COOKIE)?.value;

  // 첫 방문 등 쿠키가 없으면 prefetch를 건너뛴다 — 클라이언트가 평소대로 첫 조직을 불러온다.
  if (!orgId) return <BoardPane />;

  // 브라우저에 마지막 보드가 있으면 그걸로 먼저 그린다 — 서버가 읽기를 기다려 HTML을 늦출 이유가 없다
  // (lib/board-cache.ts, (app)/layout.tsx와 같은 판단)
  const user = await getAuthUser();
  if (user && cookieStore.get(BOARD_CACHE_COOKIE)?.value === user.id) return <BoardPane />;

  const queryClient = new QueryClient();

  // 하나라도 실패해도(나간 조직을 쿠키가 여전히 가리키는 등) 나머지는 살린다.
  // prefetchQuery를 안 쓰는 이유: 실패를 그대로 캐시에 태우면 클라이언트가 그 에러 상태부터
  // 보게 된다 — 성공한 것만 채우고 실패한 건 그냥 비워서 클라이언트의 평소 로딩 흐름에 맡긴다.
  const [membersRes, todosRes] = await Promise.allSettled([
    fetchOrgMembers(orgId),
    fetchOrgTodos(orgId),
  ]);

  if (membersRes.status === 'fulfilled' && membersRes.value.success)
    queryClient.setQueryData(boardKeys.members(orgId), membersRes.value.data);
  if (todosRes.status === 'fulfilled' && todosRes.value.success) {
    // 한 응답에서 두 캐시로 — 클라이언트의 useOrgTodos가 하는 것과 같은 분배다
    queryClient.setQueryData(boardKeys.todos(orgId), todosRes.value.data.todos);
    queryClient.setQueryData(boardKeys.doneTotals(orgId), todosRes.value.data.doneTotals);
  }

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <BoardPane />
    </HydrationBoundary>
  );
}
