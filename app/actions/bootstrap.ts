'use server';

import { requireAuth, wrap } from './_base';
import { fetchMyInvites, fetchMyOrgs, fetchOrgMembers } from './orgs';
import { fetchMyProfile } from './profile';
import { fetchOrgTodos } from './todos';
import type { ApiResponse } from '@/types/api';
import type { MemberSummary, OrgInvite, Profile, Todo } from '@/types/db';

type OrgWithRole = Extract<Awaited<ReturnType<typeof fetchMyOrgs>>, { success: true }>['data'][number];

export interface Bootstrap {
  orgs: OrgWithRole[];
  invites: OrgInvite[];
  profile: Profile;
  /** 아래 board·members가 어느 조직의 것인지. 조직이 하나도 없으면 null */
  orgId: string | null;
  board: { todos: Todo[]; doneTotals: Record<string, number> } | null;
  members: MemberSummary[] | null;
}

/**
 * 앱을 열 때 필요한 것 전부를 **한 요청으로** — iOS `/api/v1/bootstrap`.
 *
 * 예전엔 앱이 조직 목록 · 받은 초대 · 보드 · 멤버 · 프로필을 요청 다섯 개로 따로 보냈다.
 * 서버리스에서는 동시에 온 요청 다섯 개가 인스턴스를 여럿 깨울 수 있고, 요청마다 로그인 확인과
 * 앞단 처리가 붙는다. 여기서는 한 번 깨어난 함수 안에서 같은 액션들을 **병렬로** 부른다 —
 * 규칙(가드·검증)은 각 액션이 그대로 들고 있고, 이 함수는 묶어 주기만 한다.
 *
 * `orgId`는 앱이 마지막으로 보던 조직이다. 그 조직의 보드를 목록과 **같이** 출발시키고,
 * 목록에 없으면(그 사이 나갔다) 첫 조직으로 한 번 더 읽는다 — 그 경우만 왕복이 하나 는다.
 * 보드·멤버 읽기가 실패해도 목록·프로필은 돌려준다(앱이 그 조직만 따로 다시 읽으면 된다).
 */
export async function fetchBootstrap(orgId?: string | null): Promise<ApiResponse<Bootstrap>> {
  return wrap(async () => {
    await requireAuth();

    const boardFor = (id: string) => Promise.all([fetchOrgTodos(id), fetchOrgMembers(id)]);
    const guess = typeof orgId === 'string' && orgId ? boardFor(orgId) : null;

    const [orgsRes, invitesRes, profileRes] = await Promise.all([
      fetchMyOrgs(),
      fetchMyInvites(),
      fetchMyProfile(),
    ]);
    if (!orgsRes.success) throw new Error(orgsRes.error);
    if (!profileRes.success) throw new Error(profileRes.error);
    const orgs = orgsRes.data;

    const target = orgs.some(o => o.id === orgId) ? orgId! : (orgs[0]?.id ?? null);
    let board: Bootstrap['board'] = null;
    let members: Bootstrap['members'] = null;
    if (target) {
      const [todosRes, membersRes] = await (target === orgId && guess ? guess : boardFor(target));
      if (todosRes.success) board = todosRes.data;
      if (membersRes.success) members = membersRes.data;
    }

    return {
      orgs,
      invites: invitesRes.success ? invitesRes.data.filter(i => i.status === 'pending') : [],
      profile: profileRes.data,
      orgId: target,
      board,
      members,
    };
  });
}
