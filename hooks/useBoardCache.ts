'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { loadBoardCache, saveBoardCache } from '@/lib/board-cache';
import { boardKeys } from '@/lib/query-keys';
import type { MemberSummary, Profile, Todo } from '@/types/db';
import type { OrgWithRole } from '@/app/(app)/OrgContext';

const SAVE_DELAY_MS = 800;

/**
 * 마지막 보드를 브라우저에서 꺼내 쿼리 캐시에 먼저 채우고, 바뀔 때마다 다시 적어 둔다
 * (lib/board-cache.ts 참고).
 *
 * **채우는 건 하이드레이션 뒤다**(layout effect). 서버가 그린 HTML은 캐시를 모르므로 첫 렌더부터
 * 채우면 하이드레이션이 어긋난다. layout effect는 브라우저가 칠하기 전에 돌아서 깜빡임은 없다.
 * 이미 값이 있는 키(서버가 하이드레이션해 준 것)는 건드리지 않는다 — 그쪽이 더 새롭다.
 * 채운 값은 `updatedAt`이 0이라 곧바로 stale이다 — 쿼리들이 알아서 새로 읽는다. 저장 시각을 주면
 * 바꾸자마자 다시 열었을 때(30초 안) 신선한 것으로 쳐서, 방금 바꾼 순서 대신 옛 값이 남는다.
 */
export function useBoardCache(userId: string, activeOrgId: string | null) {
  const queryClient = useQueryClient();
  const activeRef = useRef(activeOrgId);
  useEffect(() => {
    activeRef.current = activeOrgId;
  }, [activeOrgId]);

  useLayoutEffect(() => {
    const cache = loadBoardCache(userId);
    if (!cache) return;
    const seed = (key: readonly unknown[], value: unknown) => {
      if (queryClient.getQueryData(key) === undefined)
        queryClient.setQueryData(key, value, { updatedAt: 0 });
    };
    seed(['my-orgs'], cache.orgs);
    seed(['my-profile'], cache.profile);
    seed(boardKeys.members(cache.orgId), cache.members);
    seed(boardKeys.todos(cache.orgId), cache.todos);
    seed(boardKeys.doneTotals(cache.orgId), cache.doneTotals);
  }, [queryClient, userId]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const save = () => {
      timer = null;
      const orgId = activeRef.current;
      if (!orgId) return;
      const orgs = queryClient.getQueryData<OrgWithRole[]>(['my-orgs']);
      const profile = queryClient.getQueryData<Profile>(['my-profile']);
      const members = queryClient.getQueryData<MemberSummary[]>(boardKeys.members(orgId));
      const todos = queryClient.getQueryData<Todo[]>(boardKeys.todos(orgId));
      const doneTotals = queryClient.getQueryData<Record<string, number>>(boardKeys.doneTotals(orgId));
      if (!orgs || !profile || !members || !todos) return;
      saveBoardCache({ userId, orgs, profile, orgId, members, todos, doneTotals: doneTotals ?? {} });
    };
    const unsubscribe = queryClient.getQueryCache().subscribe(event => {
      if (event.type !== 'updated') return;
      const head = event.query.queryKey[0];
      if (head !== 'my-orgs' && head !== 'my-profile' && head !== 'members' && head !== 'todos' && head !== 'done-totals')
        return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(save, SAVE_DELAY_MS);
    });
    return () => {
      unsubscribe();
      // 떠날 때 마저 적지 않는다 — 로그아웃으로 떠나는 길이면 방금 지운 캐시를 되살린다
      if (timer) clearTimeout(timer);
    };
  }, [queryClient, userId]);
}
