'use client';

import { useMemo } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocale } from 'next-intl';
import { updateMemberOrder } from '@/app/actions/orgs';
import { orderMembers } from '@/lib/member-order';
import { showMsg } from '@/lib/toast';
import type { MemberSummary, Profile } from '@/types/db';

/** 내가 정한 순서로 줄 세운 멤버 — 보드·팀·검색·넘기기가 같은 순서를 본다. */
export function useOrderedMembers(
  members: MemberSummary[] | undefined,
  orgId: string | null,
  userId: string,
  profile: Profile | null | undefined
): MemberSummary[] {
  const locale = useLocale();
  const saved = orgId ? profile?.member_order?.[orgId] : undefined;
  return useMemo(
    () => orderMembers(members ?? [], userId, saved ?? [], locale),
    [members, userId, saved, locale]
  );
}

/** 나를 뺀 사람들의 순서를 저장한다. 화면은 바로 바뀌고, 실패하면 되돌린다. */
export function useSaveMemberOrder(orgId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    // 서버가 읽고 합쳐 쓰므로 연달아 옮기면 한 번에 하나씩 보낸다 — 겹치면 앞의 순서가 남을 수 있다
    scope: { id: 'member-order' },
    mutationFn: async (orderedIds: string[]) => {
      const res = await updateMemberOrder(orgId!, orderedIds);
      if (!res.success) throw new Error(res.error);
    },
    onMutate: async orderedIds => {
      await queryClient.cancelQueries({ queryKey: ['my-profile'] });
      const snapshot = queryClient.getQueryData<Profile>(['my-profile']);
      queryClient.setQueryData<Profile>(['my-profile'], old =>
        old ? { ...old, member_order: { ...old.member_order, [orgId!]: orderedIds } } : old
      );
      return { snapshot };
    },
    onError: (error: Error, _orderedIds, context) => {
      if (context?.snapshot) queryClient.setQueryData(['my-profile'], context.snapshot);
      showMsg(error.message, 'error');
    },
  });
}
