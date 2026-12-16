import type { fetchLedgerEntries } from '@/app/actions/ledger';
import type { fetchOrgEvents } from '@/app/actions/events';
import type { fetchMyInvites, fetchMyOrgs, fetchOrgMembers } from '@/app/actions/orgs';
import type { fetchMyProfile } from '@/app/actions/profile';
import type { fetchOrgTodos } from '@/app/actions/todos';
import type { ApiResponse } from '@/types/api';

/**
 * 웹의 **조회**는 서버 액션이 아니라 `/api/v1` 라우트로 부른다.
 *
 * Next는 한 화면의 서버 액션을 **한 번에 하나씩만** 보낸다(앞의 액션이 끝나야 다음이 출발한다).
 * 체크를 누르면 쓰기 액션이 나가고 400ms 뒤 재조회가 붙는데, 재조회도 액션이면 그다음 체크의
 * 쓰기가 그 뒤에 줄을 선다 — 연달아 누를수록 서버 확인이 밀리고, 밀린 재조회가 늦게 도착해
 * 화면이 잠깐 옛 값으로 돌아가 보였다. 라우트는 평범한 fetch라 줄을 서지 않는다.
 *
 * **규칙은 다시 만들지 않는다.** 라우트(`apiRoute`)가 같은 액션을 그대로 부르고, 인증은
 * `getAuthUser()`가 웹 쿠키로 확인한다. 돌려주는 모양도 액션과 똑같은 `ApiResponse<T>`다 —
 * 그래서 부르는 쪽은 함수 이름만 바뀐다. 쓰기는 지금처럼 서버 액션으로 둔다(하나씩 보내는 게
 * 쓰기 순서를 지켜 주기도 한다).
 */
type Result<F extends (...args: never[]) => Promise<ApiResponse<unknown>>> = Awaited<ReturnType<F>>;

async function read<T>(path: string, body: Record<string, unknown> = {}): Promise<T> {
  try {
    const res = await fetch(`/api/v1/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'same-origin',
    });
    // 401·429도 본문은 ApiResponse 모양이다(lib/api-v1.ts)
    return (await res.json()) as T;
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : String(e) } as T;
  }
}

export const reads = {
  myOrgs: () => read<Result<typeof fetchMyOrgs>>('orgs/list'),
  myProfile: () => read<Result<typeof fetchMyProfile>>('profile/me'),
  myInvites: () => read<Result<typeof fetchMyInvites>>('orgs/myInvites'),
  orgMembers: (orgId: string) => read<Result<typeof fetchOrgMembers>>('orgs/members', { orgId }),
  orgTodos: (orgId: string) => read<Result<typeof fetchOrgTodos>>('todos/list', { orgId }),
  orgEvents: (orgId: string) => read<Result<typeof fetchOrgEvents>>('events/list', { orgId }),
  ledger: (orgId: string, month: string) =>
    read<Result<typeof fetchLedgerEntries>>('ledger/list', { orgId, month }),
};
